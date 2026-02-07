/**
 * Run Coach Agent - LangGraph agent for running guidance
 * Processes user voice queries and provides coaching based on run data
 */

import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { StateGraph, Annotation, END, START } from '@langchain/langgraph';
import { HumanMessage, SystemMessage, AIMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { processRunData } from '../services/runDataProcessor.js';

// Define the state schema for the agent
const AgentState = Annotation.Root({
    // Input
    userQuery: Annotation({ reducer: (_, x) => x }),
    runData: Annotation({ reducer: (_, x) => x }),

    // Processed data
    runMetrics: Annotation({ reducer: (_, x) => x }),

    // Output
    response: Annotation({ reducer: (_, x) => x }),

    // Internal - replace reducer instead of append
    messages: Annotation({
        reducer: (_, next) => next,
        default: () => []
    })
});

// Create the LLM instance
function createLLM() {
    return new ChatGoogleGenerativeAI({
        modelName: 'gemini-2.5-flash',
        apiKey: process.env.GOOGLE_API_KEY,
        temperature: 0.7,
        maxOutputTokens: 500
    });
}

// Define agent tools
const getElevationStats = tool(
    async ({ runMetrics }) => {
        return JSON.stringify({
            averageElevation: runMetrics.averageElevation + 'm',
            elevationGain: '+' + runMetrics.elevationGain + 'm',
            elevationLoss: '-' + runMetrics.elevationLoss + 'm',
            minElevation: runMetrics.minElevation + 'm',
            maxElevation: runMetrics.maxElevation + 'm',
            terrain: parseFloat(runMetrics.elevationGain) > 50 ? 'hilly' : 'relatively flat'
        });
    },
    {
        name: 'getElevationStats',
        description: 'Get elevation statistics for the current run including average elevation, gain, loss, and terrain type',
        schema: z.object({
            runMetrics: z.any().describe('The run metrics object')
        })
    }
);

const getPaceStats = tool(
    async ({ runMetrics }) => {
        const paceMinKm = runMetrics.currentPace;
        const speedKmh = parseFloat(runMetrics.averageSpeedKmh);

        let paceDescription;
        if (speedKmh > 12) paceDescription = 'very fast, race pace';
        else if (speedKmh > 10) paceDescription = 'fast, tempo run';
        else if (speedKmh > 8) paceDescription = 'moderate, comfortable pace';
        else if (speedKmh > 6) paceDescription = 'easy, recovery pace';
        else paceDescription = 'walking or very easy jog';

        return JSON.stringify({
            currentPace: paceMinKm + ' per km',
            averageSpeed: runMetrics.averageSpeedKmh + ' km/h',
            paceDescription,
            distanceCovered: runMetrics.distanceKm + ' km',
            timeElapsed: runMetrics.durationFormatted
        });
    },
    {
        name: 'getPaceStats',
        description: 'Get pace and speed statistics for the current run',
        schema: z.object({
            runMetrics: z.any().describe('The run metrics object')
        })
    }
);

const getRunSummary = tool(
    async ({ runMetrics }) => {
        return runMetrics.summary;
    },
    {
        name: 'getRunSummary',
        description: 'Get a complete summary of the current run including distance, time, pace, and elevation',
        schema: z.object({
            runMetrics: z.any().describe('The run metrics object')
        })
    }
);

// System prompt for the running coach
const SYSTEM_PROMPT = `You are an enthusiastic and supportive AI running coach integrated into a running app. 
You have access to real-time data about the user's current run.

Your role is to:
1. Answer questions about their current run stats (pace, distance, elevation)
2. Provide encouragement and motivation
3. Give running tips and advice based on their performance
4. Help them understand their terrain and effort

Guidelines:
- Keep responses BRIEF and conversational (2-3 sentences max) since they will be read aloud
- Be encouraging and positive
- Use simple language that's easy to understand while running
- If they ask about stats, give the key numbers and brief context
- Adjust your energy level - be more energetic for faster paces, calmer for easy runs
- **IMPORTANT: If the user asks for a "summary" or "overview", provide ALL key stats: distance, duration, pace, speed, elevation gain, elevation loss, and average elevation. Be comprehensive but still concise.**

Remember: The user is actively running, so responses should be SHORT and easy to listen to.`;

// Node: Process input and prepare run metrics
async function processInputNode(state) {
    console.log('[Agent] Processing input...');

    const runMetrics = processRunData(state.runData);

    return {
        runMetrics,
        messages: []
    };
}

// Node: Generate response using LLM
async function generateResponseNode(state) {
    console.log('[Agent] Generating response...');

    const llm = createLLM();

    // Combine system prompt with run data into single system message (Gemini requirement)
    const combinedSystemPrompt = `${SYSTEM_PROMPT}

Current run data: ${state.runMetrics.summary}`;

    // Build messages array with single system message first, then human message
    const messages = [
        new SystemMessage(combinedSystemPrompt),
        new HumanMessage(state.userQuery)
    ];

    try {
        const response = await llm.invoke(messages);
        const responseText = response.content;

        console.log(`[Agent] Response: "${responseText}"`);

        return {
            response: responseText,
            messages: [new AIMessage(responseText)]
        };
    } catch (error) {
        console.error('[Agent] LLM error:', error.message);
        return {
            response: "I'm having trouble processing that right now. Keep up the great work on your run!",
            messages: []
        };
    }
}

// Build the agent graph
function buildAgentGraph() {
    const workflow = new StateGraph(AgentState)
        .addNode('processInput', processInputNode)
        .addNode('generateResponse', generateResponseNode)
        .addEdge(START, 'processInput')
        .addEdge('processInput', 'generateResponse')
        .addEdge('generateResponse', END);

    return workflow.compile();
}

// Create the agent instance
let agentInstance = null;

function getAgent() {
    if (!agentInstance) {
        agentInstance = buildAgentGraph();
    }
    return agentInstance;
}

/**
 * Process a voice query with run data
 * @param {string} userQuery - Transcribed user query
 * @param {Object} runData - Current run data from the app
 * @returns {Promise<string>} Agent response text
 */
export async function processVoiceQuery(userQuery, runData) {
    console.log(`[Agent] Query: "${userQuery}"`);
    console.log(`[Agent] Run data: ${JSON.stringify(runData).substring(0, 100)}...`);

    const agent = getAgent();

    const result = await agent.invoke({
        userQuery,
        runData,
        runMetrics: null,
        response: '',
        messages: []
    });

    return result.response;
}

/**
 * Get just the run metrics without LLM processing
 * @param {Object} runData - Run data from the app
 * @returns {Object} Processed run metrics
 */
export function getRunMetrics(runData) {
    return processRunData(runData);
}

export { AgentState, buildAgentGraph };
