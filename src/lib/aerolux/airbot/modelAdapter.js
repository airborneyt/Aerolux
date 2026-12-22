// src/lib/aerolux/airbot/modelAdapter.js
// shared adapter pieces: request building, response parsing (JSON and SSE),
// and the normalised response shape

import { AirbotError, ERROR_CODES, classifyError } from './errors.js';
import { t } from '../../../stores/locale.svelte.js';
import { TOOL_DEFS } from './toolRegistry.js';
import { ALGORITHMS, EASINGS } from './tools/crossEditorTools.js';

const OPTIONAL_ARGS = {
    add_node: ['params', 'position', 'alias', 'parentRef'],
    set_time_range: ['start', 'end'],
    add_auto_point: ['interp'],
    create_gradient: ['steps', 'hslDir', 'hueShift'],
    search_documentation: ['category', 'limit'],
    propose_action: ['docPath', 'section', 'reason', 'label'],
};

const TOOL_DESCRIPTIONS = {
    search_documentation: 'Search the bundled offline Aerolux documentation for this version. Returns ranked excerpts and references with docPath and heading. Use it for any question about nodes, parameters, settings, MIDI, Launchpad or troubleshooting.',
    get_app_context: 'Read a compact snapshot of the live Aerolux application: version, page, graph summary, selection, transport, devices, validation findings, settings, Velocity editor and Launchpad status.',
    propose_action: 'Propose one safe navigation action for the user to confirm (open_docs, open_settings or open_fix_mode). This only shows a button; it never executes the action.',
};

const ARG_SCHEMAS = {
    nodeId: { type: 'string', description: 'Node type id from list_nodes, for example "sweep". This is a type, not an instance id.' },
    instanceRef: { type: 'string', description: 'Node ref from get_current_graph (for example n4), or an alias from add_node. Works for nodes inside composites too.' },
    parentRef: { type: 'string', description: 'Ref of a composite to add the node inside. Omit to add it at the top level.' },
    key: { type: 'string', description: 'Parameter name, as shown by get_node_schema.' },
    value: { description: 'New parameter value, matching the parameter type from get_node_schema.' },
    fromRef: { type: 'string', description: 'Ref or alias of the source node, whose output is used.' },
    fromPort: { type: 'string', enum: ['output'] },
    toRef: { type: 'string', description: 'Ref or alias of the destination node. It must take input. Both ends of a wire must be on the same level.' },
    toPort: { type: 'string', enum: ['input', 'inputB'] },
    wireRef: { type: 'string', description: 'Wire ref from get_current_graph (for example w2).' },
    property: { type: 'string', description: 'Automatable parameter name, as shown by get_node_schema.' },
    tick: { type: 'number', description: 'Timeline tick for the breakpoint.' },
    params: { type: 'object', description: 'Parameter values keyed by parameter name.' },
    position: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } } },
    alias: { type: 'string', description: 'Short name for this node, usable in later calls in this run.' },
    start: { type: 'number', description: 'Start tick of the active range.' },
    end: { type: 'number', description: 'End tick of the active range.' },
    gradientId: { type: 'string', description: 'Id returned by create_gradient.' },
    stops: {
        type: 'array',
        minItems: 2,
        maxItems: 16,
        description: 'Gradient colour stops, 2 to 16. Each stop is {"pos": 0..1, "ci": palette index 1..127 from get_palette}. Use pos 0 for the first stop and pos 1 for the last.',
        items: {
            type: 'object',
            properties: { pos: { type: 'number', minimum: 0, maximum: 1 }, ci: { type: 'integer', minimum: 1, maximum: 127 } },
            required: ['pos', 'ci'],
        },
    },
    algorithm: { type: 'string', enum: [...ALGORITHMS] },
    easing: { type: 'string', enum: [...EASINGS] },
    steps: { type: 'integer', minimum: 2, maximum: 32, description: 'Output length, 2 to 32.' },
    hslDir: { type: 'string', enum: ['shortest', 'longest'] },
    hueShift: { type: 'number' },
    query: { type: 'string', description: 'Natural-language or keyword search query for the local Aerolux documentation.' },
    category: { type: 'string', description: 'Optional documentation category or path filter, for example "Kinetic Nodes", "Velocity" or "troubleshooting".' },
    limit: { type: 'integer', minimum: 1, maximum: 6, description: 'Maximum number of documentation excerpts to return (1-6).' },
    type: { type: 'string', enum: ['open_docs', 'open_settings', 'open_fix_mode'], description: 'Allowed action type. Actions are proposals only and require an explicit user click.' },
    docPath: { type: 'string', description: 'Documentation path from a search_documentation reference, for example "kinetic/nodes/colour/hue-shift.md".' },
    section: { type: 'string', enum: ['general', 'editor', 'airbot', 'sound', 'storage', 'about'], description: 'Settings section to open.' },
    reason: { type: 'string', description: 'Short reason the action would help.' },
    label: { type: 'string', description: 'Optional short button label for the proposed action.' },
};

export function toolSchemasFor(effortLevel) {
    return TOOL_DEFS
        .filter(d => d.effortLevels.includes(effortLevel))
        .map(d => {
            const names = [...d.requiredArgs, ...(OPTIONAL_ARGS[d.name] ?? [])];
            return {
                type: 'function',
                function: {
                    name: d.name,
                    description: TOOL_DESCRIPTIONS[d.name] ?? d.name.replace(/_/g, ' '),
                    parameters: {
                        type: 'object',
                        properties: Object.fromEntries(names.map(n => [n, ARG_SCHEMAS[n] ?? {}])),
                        required: [...d.requiredArgs],
                    },
                },
            };
        });
}

export function buildChatBody({ model, messages, tools = null, stream = true }) {
    const body = { model, messages, stream, temperature: 0.2 };
    if (tools?.length) body.tools = tools;
    return body;
}

function normaliseUsage(u) {
    return { promptTokens: u?.prompt_tokens ?? 0, completionTokens: u?.completion_tokens ?? 0 };
}

function normaliseToolCall(tc, i) {
    const raw = tc.function?.arguments;
    let args = {};
    if (typeof raw === 'string' && raw.trim()) {
        try { args = JSON.parse(raw); }
        catch {
            throw new AirbotError(ERROR_CODES.MODEL_ERROR, `Malformed arguments for tool "${tc.function?.name}".`, { recoverable: true });
        }
    } else if (raw && typeof raw === 'object') {
        args = raw;
    }
    return { id: tc.id ?? `call_${i}`, name: tc.function?.name ?? '', arguments: args };
}

export function parseChatCompletionJson(obj) {
    const choice = obj?.choices?.[0];
    if (!choice) throw new AirbotError(ERROR_CODES.MODEL_ERROR, 'Response contained no choices.', { recoverable: true });
    const msg = choice.message ?? {};
    return {
        text: msg.content ?? '',
        toolCalls: (msg.tool_calls ?? []).map(normaliseToolCall),
        finishReason: choice.finish_reason ?? 'stop',
        usage: normaliseUsage(obj.usage),
        thinking: msg.reasoning_content ?? null,
    };
}

// malformed data lines are skipped
export function parseSSE(text) {
    let content = '';
    let thinking = '';
    let finish = null;
    let usage = null;
    const calls = new Map();

    for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;

        let chunk;
        try { chunk = JSON.parse(payload); } catch { continue; }

        const choice = chunk.choices?.[0];
        const delta = choice?.delta ?? {};
        if (delta.content) content += delta.content;
        if (delta.reasoning_content) thinking += delta.reasoning_content;

        for (const tc of delta.tool_calls ?? []) {
            const idx = tc.index ?? 0;
            const acc = calls.get(idx) ?? { id: null, name: '', args: '' };
            if (tc.id) acc.id = tc.id;
            if (tc.function?.name) acc.name += tc.function.name;
            if (tc.function?.arguments) acc.args += tc.function.arguments;
            calls.set(idx, acc);
        }

        if (choice?.finish_reason) finish = choice.finish_reason;
        if (chunk.usage) usage = chunk.usage;
    }

    return {
        choices: [{
            message: {
                content,
                reasoning_content: thinking || null,
                tool_calls: [...calls.entries()]
                    .sort((a, b) => a[0] - b[0])
                    .map(([, a]) => ({ id: a.id, function: { name: a.name, arguments: a.args } })),
            },
            finish_reason: finish ?? 'stop',
        }],
        usage,
    };
}

function safeJson(text) {
    try { return JSON.parse(text); }
    catch {
        throw new AirbotError(ERROR_CODES.MODEL_ERROR, 'Provider returned a non-JSON body.', { recoverable: true });
    }
}

function serverDetail(text) {
    try {
        const obj = JSON.parse(text);
        const m = obj?.error?.message ?? obj?.error ?? obj?.message;
        if (typeof m === 'string' && m) return m.slice(0, 600);
    } catch {  }
    const raw = String(text ?? '').trim();
    return raw ? raw.slice(0, 600) : null;
}

export function parseResponseBody(status, text) {
    const detail = serverDetail(text);
    const tail = detail ? `: ${detail}` : '';
    if (status === 401 || status === 403) {
        throw new AirbotError(ERROR_CODES.PROVIDER_ERROR, `Provider rejected credentials (HTTP ${status})${tail}`, { recoverable: false });
    }
    if (status === 429 || status >= 500) {
        throw new AirbotError(ERROR_CODES.PROVIDER_ERROR, `Provider transient failure (HTTP ${status})${tail}`, { recoverable: true });
    }
    if (status < 200 || status >= 300) {
        throw new AirbotError(ERROR_CODES.PROVIDER_ERROR, `Provider returned HTTP ${status}${tail}`, { recoverable: false });
    }
    const obj = text.trimStart().startsWith('data:') ? parseSSE(text) : safeJson(text);
    return parseChatCompletionJson(obj);
}

export async function postChat({ transport, url, body, headers, signal }) {
    if (signal?.aborted) throw new AirbotError(ERROR_CODES.CANCELLED, t('airbot.error.cancelled'));
    let res;
    try {
        res = await transport.post(url, body, { headers, signal });
    } catch (err) {
        throw classifyError(err);
    }
    return parseResponseBody(res.status, res.text);
}


export function fallbackProtocolPrompt(tools) {
    const lines = tools.map(t => `- ${t.function.name}(${Object.keys(t.function.parameters.properties).join(', ')})`);
    return [
        'You can call tools. Reply with ONLY one JSON object, no prose outside it:',
        '{"text": "<optional short message>", "toolCalls": [{"name": "<tool>", "arguments": {...}}]}',
        'Use an empty toolCalls array when the goal is finished.',
        'Available tools:',
        ...lines,
    ].join('\n');
}

export function flattenForFallback(messages) {
    return messages.map(m => {
        if (m.role === 'tool') {
            return { role: 'user', content: `Tool result (${m.tool_call_id}): ${m.content}` };
        }
        if (m.tool_calls?.length) {
            return {
                role: 'assistant',
                content: JSON.stringify({
                    text: m.content ?? '',
                    toolCalls: m.tool_calls.map(c => ({ name: c.function.name, arguments: JSON.parse(c.function.arguments) })),
                }),
            };
        }
        return { role: m.role, content: m.content };
    });
}

export function parseFallbackContent(content) {
    const start = content.indexOf('{');
    const end = content.lastIndexOf('}');
    if (start === -1 || end <= start) {
        throw new AirbotError(ERROR_CODES.MODEL_ERROR, 'Fallback reply contained no JSON object.', { recoverable: true });
    }
    let obj;
    try { obj = JSON.parse(content.slice(start, end + 1)); }
    catch {
        throw new AirbotError(ERROR_CODES.MODEL_ERROR, 'Fallback reply was not valid JSON.', { recoverable: true });
    }
    const calls = Array.isArray(obj.toolCalls) ? obj.toolCalls : [];
    for (const c of calls) {
        if (typeof c?.name !== 'string') {
            throw new AirbotError(ERROR_CODES.MODEL_ERROR, 'Fallback tool call is missing a name.', { recoverable: true });
        }
    }
    return {
        text: typeof obj.text === 'string' ? obj.text : '',
        toolCalls: calls.map((c, i) => ({
            id: `fb_${i}`,
            name: c.name,
            arguments: c.arguments && typeof c.arguments === 'object' ? c.arguments : {},
        })),
        finishReason: calls.length ? 'tool_calls' : 'stop',
        usage: { promptTokens: 0, completionTokens: 0 },
        thinking: null,
    };
}
