// src/lib/aerolux/airbot/externalAdapter.js
// external OpenAI-compatible adapter
// native tools with prompt+parse+repair fallback lives inside this adapter

import { AirbotError, ERROR_CODES, isAbortError, classifyError } from './errors.js';
import { t } from '../../../stores/locale.svelte.js';
import {
    buildChatBody, postChat, parseResponseBody, fallbackProtocolPrompt, flattenForFallback, parseFallbackContent,
} from './modelAdapter.js';
import { makeCapabilities, probeReachable, probeNativeToolCalling } from './capabilities.js';
import { createSseParser, createChatAccumulator } from './sseStream.js';
import { emitThinking, emitAnswer } from './liveStream.js';

export function createExternalAdapter({ baseUrl, model, transport, contextWindow = 0 }) {
    if (!/^https?:\/\//.test(baseUrl)) {
        throw new AirbotError(ERROR_CODES.PROVIDER_ERROR, 'External adapter needs an http(s) base URL.');
    }
    const root = baseUrl.replace(/\/+$/, '');
    const chatUrl = `${root}/v1/chat/completions`;
    const modelsUrl = `${root}/v1/models`;
    const headers = { 'Content-Type': 'application/json' };

    let toolMode = null;

    function chat({ messages, tools, signal }) {
        const body = buildChatBody({ model, messages, tools, stream: true });
        if (!transport.stream) return postChat({ transport, url: chatUrl, body, headers, signal });
        return postChatStream({ transport, url: chatUrl, body, signal });
    }

    async function nativeTurn({ messages, tools, signal }) {
        return chat({ messages, tools, signal });
    }

    async function fallbackTurn({ messages, tools, signal }) {
        const protocol = [
            { role: 'system', content: fallbackProtocolPrompt(tools ?? []) },
            ...flattenForFallback(messages),
        ];
        const first = await chat({ messages: protocol, tools: null, signal });
        try {
            return parseFallbackContent(first.text);
        } catch {
            const repaired = await chat({
                messages: [
                    ...protocol,
                    { role: 'assistant', content: first.text },
                    { role: 'user', content: 'Your reply was not valid. Reply with only the JSON object described above.' },
                ],
                tools: null,
                signal,
            });
            return parseFallbackContent(repaired.text);
        }
    }

    return {
        provider: 'external',

        async generateTurn({ messages, tools, signal, mode }) {
            if (signal?.aborted) throw new AirbotError(ERROR_CODES.CANCELLED, t('airbot.error.cancelled'));
            if (mode === 'plain' || !tools?.length) return chat({ messages, tools: null, signal });
            if (mode !== 'probe' && toolMode === 'fallback') return fallbackTurn({ messages, tools, signal });
            return nativeTurn({ messages, tools, signal });
        },

        async probe({ signal, lightweight = false } = {}) {
            const reachable = await probeReachable(transport, modelsUrl, { headers, signal });
            if (!reachable) {
                toolMode = null;
                return { reachable: false, toolCalling: false, toolMode: null, capabilities: makeCapabilities({ provider: 'external', contextWindow }) };
            }

            if (lightweight) {
                const toolCalling = toolMode !== null;
                return {
                    reachable: true,
                    toolCalling,
                    toolMode,
                    capabilities: makeCapabilities({ toolCalling, toolMode, contextWindow, provider: 'external' }),
                };
            }

            const native = await probeNativeToolCalling(
                (m, t, s) => nativeTurn({ messages: m, tools: t, signal: s }),
                signal,
            );
            if (native) {
                toolMode = 'native';
            } else {
                const fb = await probeNativeToolCalling(
                    (m, t, s) => fallbackTurn({ messages: m, tools: t, signal: s }),
                    signal,
                ).catch(err => { if (isAbortError(err)) throw classifyError(err); return false; });
                toolMode = fb ? 'fallback' : null;
            }

            const toolCalling = toolMode !== null;
            return {
                reachable: true,
                toolCalling,
                toolMode,
                capabilities: makeCapabilities({ toolCalling, toolMode, contextWindow, provider: 'external' }),
            };
        },
    };
}

export async function postChatStream({ transport, url, body, signal }) {
    const parser = createSseParser();
    const acc = createChatAccumulator();
    const handle = text => {
        for (const ev of parser.push(text)) {
            if (ev.json) acc.apply(ev.json, { onThinking: emitThinking, onAnswer: emitAnswer });
        }
    };
    try {
        await transport.stream(url, body, { signal, onChunk: handle });
    } catch (err) {
        throw classifyError(err);
    }
    return parseResponseBody(200, JSON.stringify(acc.result()));
}
