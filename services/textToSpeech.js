/**
 * Cartesia Text-to-Speech Service
 * Converts text responses to natural speech audio
 */

import { CartesiaClient } from '@cartesia/cartesia-js';

// Initialize Cartesia client
const client = new CartesiaClient({
    apiKey: process.env.CARTESIA_API_KEY
});

// Default voice - Sonic (fast, natural voice)
const DEFAULT_VOICE_ID = 'f786b574-daa5-4673-aa0c-cbe3e8534c02'; // Sonic English

/**
 * Synthesize speech from text
 * @param {string} text - Text to convert to speech
 * @param {Object} options - TTS options
 * @returns {Promise<Buffer>} Audio buffer (WAV format)
 */
export async function synthesizeSpeech(text, options = {}) {
    try {
        const {
            voiceId = DEFAULT_VOICE_ID,
            modelId = 'sonic-english',
        } = options;

        console.log(`[TTS] Synthesizing: "${text.substring(0, 50)}..."`);

        const response = await client.tts.bytes({
            modelId,
            transcript: text,
            voice: {
                mode: 'id',
                id: voiceId
            },
            outputFormat: {
                container: 'raw',
                encoding: 'pcm_s16le',
                sampleRate: 16000
            }
        });

        // Handle streaming response - collect all chunks
        let audioBuffer;
        if (response instanceof Buffer) {
            audioBuffer = response;
        } else if (typeof response.arrayBuffer === 'function') {
            // It's a Response-like object
            const arrayBuffer = await response.arrayBuffer();
            audioBuffer = Buffer.from(arrayBuffer);
        } else if (response[Symbol.asyncIterator]) {
            // It's an async iterable stream
            const chunks = [];
            for await (const chunk of response) {
                chunks.push(Buffer.from(chunk));
            }
            audioBuffer = Buffer.concat(chunks);
        } else {
            // Try to convert directly
            audioBuffer = Buffer.from(response);
        }

        // Add WAV header for browser playback
        const wavBuffer = addWavHeader(audioBuffer, 16000, 1, 16);

        console.log(`[TTS] Generated ${wavBuffer.length} bytes of audio`);
        return wavBuffer;

    } catch (error) {
        console.error('[TTS] Error synthesizing speech:', error.message);
        throw new Error(`Text-to-speech failed: ${error.message}`);
    }
}

/**
 * Add WAV header to raw PCM data
 * @param {Buffer} pcmData - Raw PCM audio data
 * @param {number} sampleRate - Sample rate in Hz
 * @param {number} channels - Number of channels (1 for mono)
 * @param {number} bitsPerSample - Bits per sample (16)
 * @returns {Buffer} WAV file buffer
 */
function addWavHeader(pcmData, sampleRate, channels, bitsPerSample) {
    const dataLength = pcmData.length;
    const headerLength = 44;
    const totalLength = headerLength + dataLength;
    const buffer = Buffer.alloc(totalLength);

    // RIFF header
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(totalLength - 8, 4);
    buffer.write('WAVE', 8);

    // fmt chunk
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16); // fmt chunk size
    buffer.writeUInt16LE(1, 20); // audio format (PCM)
    buffer.writeUInt16LE(channels, 22);
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * channels * bitsPerSample / 8, 28); // byte rate
    buffer.writeUInt16LE(channels * bitsPerSample / 8, 32); // block align
    buffer.writeUInt16LE(bitsPerSample, 34);

    // data chunk
    buffer.write('data', 36);
    buffer.writeUInt32LE(dataLength, 40);
    pcmData.copy(buffer, 44);

    return buffer;
}

/**
 * Get available voices (subset of common voices)
 * @returns {Array} Available voice options
 */
export function getAvailableVoices() {
    return [
        { id: 'a0e99841-438c-4a64-b679-ae501e7d6091', name: 'Sonic', description: 'Fast, natural male voice' },
        { id: '79a125e8-cd45-4c13-8a67-188112f4dd22', name: 'Barbershop Man', description: 'Deep male voice' },
        { id: '694f9389-aac1-45b6-b726-9d9369183238', name: 'British Lady', description: 'Elegant British female' },
        { id: 'a3520a8f-226a-428d-9f4a-eb3f1b7a6142', name: 'Pilot Over Intercom', description: 'Clear announcement style' }
    ];
}
