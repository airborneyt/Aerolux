// src/lib/aerolux/airbot/localAdapter.js
// local llama-server adapter. localhost only; GBNF grammar stays here

import { AirbotError, ERROR_CODES } from './errors.js';
import { buildChatBody, postChat } from './modelAdapter.js';
import { makeCapabilities, probeReachable, probeNativeToolCalling } from './capabilities.js';

const LOCAL_URL = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;

export function createLocalAdapter({ baseUrl, transport, grammar = null, contextWindow = 16384, thinking = false, sampling = null }) {
    if (!LOCAL_URL.test(baseUrl)) {
        throw new AirbotError(ERROR_CODES.PROVIDER_ERROR, 'Local adapter target must be a localhost URL.');
    }
    const chatUrl = `${baseUrl}/v1/chat/completions`;
    const headers = { 'Content-Type': 'application/json' };

    function chat({ messages, tools, signal, useGrammar = true }) {
        const body = buildChatBody({ model: 'local', messages, tools, stream: true });
        if (sampling) Object.assign(body, sampling);
        if (useGrammar && grammar) body.grammar = grammar;
        return postChat({ transport, url: chatUrl, body, headers, signal });
    }

    return {
        provider: 'local',

        async generateTurn({ messages, tools, signal }) {
            return chat({ messages, tools, signal });
        },

        async probe({ signal } = {}) {
            const reachable = await probeReachable(transport, `${baseUrl}/health`, { headers, signal });
            if (!reachable) {
                return { reachable: false, toolCalling: false, toolMode: null, capabilities: makeCapabilities({ provider: 'local', contextWindow }) };
            }
            // grammar is off during probing so constrained output can't mask native tool support
            const native = await probeNativeToolCalling(
                (m, t, s) => chat({ messages: m, tools: t, signal: s, useGrammar: false }),
                signal,
            );
            return {
                reachable: true,
                toolCalling: native,
                toolMode: native ? 'native' : null,
                capabilities: makeCapabilities({
                    toolCalling: native, toolMode: native ? 'native' : null,
                    thinking, contextWindow, provider: 'local',
                }),
            };
        },
    };
}
