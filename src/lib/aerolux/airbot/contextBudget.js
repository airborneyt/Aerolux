// src/lib/aerolux/airbot/contextBudget.js
// keeps each request inside the model's context window

import { AirbotError, ERROR_CODES } from './errors.js';

export const CHARS_PER_TOKEN = 4;
export const OUTPUT_RESERVE_TOKENS = 1024;
export const WINDOW_HEADROOM = 0.85;
export const TOOL_RESULT_CHARS = 1200;
export const KEEP_RECENT_TOOL_RESULTS = 2;

const OMITTED = JSON.stringify({ ok: true, omitted: true, note: 'Earlier result omitted to fit the model context.' });

export function estimateTokens(value) {
    return Math.ceil(JSON.stringify(value ?? '').length / CHARS_PER_TOKEN);
}

export function promptBudget(contextWindow) {
    return Math.floor(contextWindow * WINDOW_HEADROOM) - OUTPUT_RESERVE_TOKENS;
}

// messages[0] is the system prompt and messages[1] the goal (always kept)
// returns { messages, trimmed }, throws if the head alone cannot fit
export function fitHistory(messages, { maxTokens, schemaTokens = 0 }) {
    const total = list => estimateTokens(list) + schemaTokens;
    let trimmed = false;

    let out = messages.map(m => {
        if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > TOOL_RESULT_CHARS) {
            trimmed = true;
            return { ...m, content: m.content.slice(0, TOOL_RESULT_CHARS) + ' …[truncated]' };
        }
        return m;
    });
    if (total(out) <= maxTokens) return { messages: out, trimmed };

    const toolIdx = out.flatMap((m, i) => (m.role === 'tool' ? [i] : []));
    for (const i of toolIdx.slice(0, Math.max(0, toolIdx.length - KEEP_RECENT_TOOL_RESULTS))) {
        out[i] = { ...out[i], content: OMITTED };
        trimmed = true;
        if (total(out) <= maxTokens) return { messages: out, trimmed };
    }

    const head = out.slice(0, 2);
    const groups = [];
    for (const m of out.slice(2)) {
        if (m.role === 'assistant' || groups.length === 0) groups.push([m]);
        else groups[groups.length - 1].push(m);
    }
    while (groups.length > 1 && total([...head, ...groups.flat()]) > maxTokens) {
        groups.shift();
        trimmed = true;
    }
    out = [...head, ...groups.flat()];
    if (total(out) <= maxTokens) return { messages: out, trimmed };

    throw new AirbotError(
        ERROR_CODES.PROVIDER_ERROR,
        'The request is still too large for the model context after trimming. Shorten the goal or increase the model context size.',
        { recoverable: false },
    );
}
