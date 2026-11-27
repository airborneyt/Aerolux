// src/lib/aerolux/airbot/capabilities.js
// capability object, context check, and probe helpers

import { classifyError, isAbortError, ERROR_CODES } from './errors.js';

export const MIN_CONTEXT_WINDOW = 16384;
export const PROBE_TOOL_NAME = 'airbot_probe';

export const PROBE_TOOL = Object.freeze({
    type: 'function',
    function: {
        name: PROBE_TOOL_NAME,
        description: 'Capability probe. Call with ok=true.',
        parameters: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    },
});

export function makeCapabilities(overrides = {}) {
    return {
        toolCalling: false,
        toolMode: null,
        structuredOutput: false,
        streaming: true,
        thinking: false,
        contextWindow: 0,
        provider: 'local',
        ...overrides,
    };
}

// contextWindow 0 means unknown (common for external endpoints); not a failure
export function contextCheck(caps) {
    if (!caps.contextWindow) return { ok: true, unknown: true };
    return { ok: caps.contextWindow >= MIN_CONTEXT_WINDOW, unknown: false };
}

export async function probeReachable(transport, url, { headers, signal } = {}) {
    try {
        const res = await transport.get(url, { headers, signal });
        return res.status >= 200 && res.status < 300;
    } catch (err) {
        const e = classifyError(err);
        if (e.code === ERROR_CODES.CANCELLED) throw e;
        return false;
    }
}

// generate(messages, tools, signal) must resolve to a normalised response
export async function probeNativeToolCalling(generate, signal) {
    try {
        const res = await generate(
            [{ role: 'user', content: `Call ${PROBE_TOOL_NAME} with ok=true.` }],
            [PROBE_TOOL],
            signal,
        );
        return res.toolCalls.some(c => c.name === PROBE_TOOL_NAME);
    } catch (err) {
        if (isAbortError(err)) throw classifyError(err);
        return false;
    }
}

// keyed cache
export function createCapabilityCache() {
    const store = new Map();
    return {
        async resolve(key, probeFn) {
            if (!store.has(key)) store.set(key, await probeFn());
            return store.get(key);
        },
        clear() { store.clear(); },
    };
}
