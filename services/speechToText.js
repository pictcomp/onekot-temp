/**
 * AssemblyAI Speech-to-Text Service
 * Converts audio input to text using AssemblyAI
 */

import { AssemblyAI } from 'assemblyai';

// Initialize client
const client = new AssemblyAI({
    apiKey: process.env.ASSEMBLYAI_API_KEY
});

/**
 * Transcribe audio buffer to text
 * @param {Buffer} audioBuffer - Audio data buffer
 * @returns {Promise<string>} Transcribed text
 */
export async function transcribeAudio(audioBuffer) {
    try {
        console.log('[STT] Sending audio to AssemblyAI for transcription...');

        // AssemblyAI can transcribe directly from a buffer
        const transcript = await client.transcripts.transcribe({
            audio: audioBuffer,
            language_code: 'en',
            speech_models: ['universal-2']
        });

        if (transcript.status === 'error') {
            throw new Error(transcript.error || 'Transcription failed');
        }

        const transcription = transcript.text || '';
        console.log(`[STT] Transcription: "${transcription}"`);

        return transcription;

    } catch (error) {
        console.error('[STT] Error transcribing audio:', error.message);
        throw new Error(`Speech-to-text failed: ${error.message}`);
    }
}

/**
 * Get supported audio formats
 * @returns {Array} List of supported formats
 */
export function getSupportedFormats() {
    return [
        'audio/webm',
        'audio/webm;codecs=opus',
        'audio/wav',
        'audio/mp3',
        'audio/flac',
        'audio/ogg',
        'audio/m4a'
    ];
}
