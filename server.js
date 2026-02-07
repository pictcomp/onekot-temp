/**
 * OneKot Voice Agent Server
 * Express.js server with LangGraph agent for running guidance
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

import { transcribeAudio } from './services/speechToText.js';
import { synthesizeSpeech, getAvailableVoices } from './services/textToSpeech.js';
import { processVoiceQuery, getRunMetrics } from './agent/runCoachAgent.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// Configure multer for audio file uploads (in memory)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB max
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ============================================
// ENDPOINTS
// ============================================

/**
 * POST /api/voice
 * Main voice processing endpoint
 * Receives audio + run data, returns audio response
 */
app.post('/api/voice', upload.single('audio'), async (req, res) => {
    const startTime = Date.now();

    try {
        // Parse run data from form field
        let runData;
        try {
            runData = JSON.parse(req.body.runData || '{}');
        } catch (e) {
            return res.status(400).json({ error: 'Invalid runData JSON' });
        }

        if (!req.file) {
            return res.status(400).json({ error: 'No audio file provided' });
        }

        console.log(`[Voice] Received audio: ${req.file.size} bytes, mimetype: ${req.file.mimetype}`);
        console.log(`[Voice] Run data keys: ${Object.keys(runData).join(', ')}`);

        // Step 1: Speech-to-Text
        const transcription = await transcribeAudio(req.file.buffer);

        if (!transcription || transcription.trim() === '') {
            return res.status(400).json({ error: 'Could not transcribe audio. Please try again.' });
        }

        // Step 2: Process with LangGraph agent
        const agentResponse = await processVoiceQuery(transcription, runData);

        // Step 3: Text-to-Speech
        const audioBuffer = await synthesizeSpeech(agentResponse);

        const processingTime = Date.now() - startTime;
        console.log(`[Voice] Total processing time: ${processingTime}ms`);

        // Return response with audio
        res.json({
            success: true,
            transcription,
            response: agentResponse,
            audio: audioBuffer.toString('base64'),
            audioMimeType: 'audio/wav',
            processingTimeMs: processingTime
        });

    } catch (error) {
        console.error('[Voice] Error:', error);
        res.status(500).json({
            error: 'Voice processing failed',
            details: error.message
        });
    }
});

/**
 * POST /api/process-text
 * Text-only endpoint for testing (bypasses STT)
 */
app.post('/api/process-text', async (req, res) => {
    const startTime = Date.now();

    try {
        const { text, runData = {} } = req.body;

        if (!text || text.trim() === '') {
            return res.status(400).json({ error: 'No text provided' });
        }

        console.log(`[Text] Query: "${text}"`);

        // Process with LangGraph agent
        const agentResponse = await processVoiceQuery(text, runData);

        // Generate audio response
        const audioBuffer = await synthesizeSpeech(agentResponse);

        const processingTime = Date.now() - startTime;

        res.json({
            success: true,
            query: text,
            response: agentResponse,
            audio: audioBuffer.toString('base64'),
            audioMimeType: 'audio/wav',
            processingTimeMs: processingTime,
            runMetrics: getRunMetrics(runData)
        });

    } catch (error) {
        console.error('[Text] Error:', error);
        res.status(500).json({
            error: 'Text processing failed',
            details: error.message
        });
    }
});

/**
 * POST /api/analyze-run
 * Returns just the computed run metrics (no LLM)
 */
app.post('/api/analyze-run', (req, res) => {
    try {
        const { runData = {} } = req.body;
        const metrics = getRunMetrics(runData);

        res.json({
            success: true,
            metrics
        });

    } catch (error) {
        console.error('[Analyze] Error:', error);
        res.status(500).json({
            error: 'Analysis failed',
            details: error.message
        });
    }
});

/**
 * GET /api/voices
 * List available TTS voices
 */
app.get('/api/voices', (req, res) => {
    res.json({
        voices: getAvailableVoices()
    });
});

/**
 * GET /health
 * Health check endpoint
 */
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        config: {
            assemblyAiStt: !!process.env.ASSEMBLYAI_API_KEY,
            googleLlm: !!process.env.GOOGLE_API_KEY,
            cartesiaTts: !!process.env.CARTESIA_API_KEY
        }
    });
});

// ============================================
// START SERVER
// ============================================

app.listen(PORT, () => {
    console.log(`\n🏃 OneKot Voice Agent Server`);
    console.log(`   Running on: http://localhost:${PORT}`);
    console.log(`\n📋 Endpoints:`);
    console.log(`   POST /api/voice        - Voice input + run data → Audio response`);
    console.log(`   POST /api/process-text - Text input (for testing)`);
    console.log(`   POST /api/analyze-run  - Get run metrics only`);
    console.log(`   GET  /api/voices       - List TTS voices`);
    console.log(`   GET  /health           - Health check`);
    console.log(`\n🔧 Configuration:`);
    console.log(`   AssemblyAI STT: ${process.env.ASSEMBLYAI_API_KEY ? '✓' : '✗ Missing ASSEMBLYAI_API_KEY'}`);
    console.log(`   Google LLM: ${process.env.GOOGLE_API_KEY ? '✓' : '✗ Missing GOOGLE_API_KEY'}`);
    console.log(`   Cartesia TTS: ${process.env.CARTESIA_API_KEY ? '✓' : '✗ Missing CARTESIA_API_KEY'}`);
    console.log('');
});
