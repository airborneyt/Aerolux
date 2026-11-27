// src/lib/aerolux/airbot/seeStream.js
// parses an OpenAI-compatible server-sent event stream and rebuilds the reply as the
// non-streaming response body

export function createSseParser() {
    let buffer = '';
    return {
        push(text) {
            buffer += text;
            const events = [];
            let idx;
            while ((idx = buffer.indexOf('\n')) !== -1) {
                const line = buffer.slice(0, idx).replace(/\r$/, '');
                buffer = buffer.slice(idx + 1);
                if (!line.startsWith('data:')) continue;
                const data = line.slice(5).trim();
                if (!data) continue;
                if (data === '[DONE]') { events.push({ done: true }); continue; }
                try { events.push({ json: JSON.parse(data) }); } catch { /* malformed line: skip */ }
            }
            return events;
        },
    };
}

export function createChatAccumulator() {
    let content = '';
    let thinking = '';
    let finish = null;
    let usage = null;
    const toolCalls = new Map();
    return {
        apply(json, { onThinking, onAnswer } = {}) {
            if (json?.usage) usage = json.usage;
            const choice = json?.choices?.[0];
            if (!choice) return;
            const delta = choice.delta ?? {};
            const reasoning = delta.reasoning_content ?? delta.reasoning ?? null;
            if (reasoning) { thinking += reasoning; onThinking?.(reasoning); }
            if (delta.content) { content += delta.content; onAnswer?.(delta.content); }
            for (const tc of delta.tool_calls ?? []) {
                const i = tc.index ?? toolCalls.size;
                const cur = toolCalls.get(i) ?? { id: null, type: 'function', function: { name: '', arguments: '' } };
                if (tc.id) cur.id = tc.id;
                if (tc.function?.name) cur.function.name += tc.function.name;
                if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
                toolCalls.set(i, cur);
            }
            if (choice.finish_reason) finish = choice.finish_reason;
        },
        result() {
            const message = { role: 'assistant', content: content || null };
            if (thinking) message.reasoning_content = thinking;
            if (toolCalls.size) message.tool_calls = [...toolCalls.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
            return { choices: [{ index: 0, message, finish_reason: finish ?? (toolCalls.size ? 'tool_calls' : 'stop') }], usage };
        },
        thinking: () => thinking,
        answer: () => content,
    };
}
