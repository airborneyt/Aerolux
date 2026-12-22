// src/lib/aerolux/airbot/externalTransport.js
// sends external-endpoint calls through the rust side (airbot_external.rs)

import { t } from '../../../stores/locale.svelte.js';

const ALLOWED_ROUTES = [/\/v1\/chat\/completions$/, /\/v1\/models$/];

function routeAllowed(url, { streamOnly = false } = {}) {
    let parsed;
    try { parsed = new URL(url); } catch { return false; }
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
    const routes = streamOnly ? ALLOWED_ROUTES.slice(0, 1) : ALLOWED_ROUTES;
    return routes.some(r => r.test(parsed.pathname));
}

export function createExternalTransport(invoke, listen = null) {
    async function call(method, url, body, { headers = {}, signal } = {}) {
        if (!routeAllowed(url)) throw new Error(`Unsupported external route: ${url}`);
        if (signal?.aborted) throw Object.assign(new Error(t('airbot.error.cancelled')), { name: 'AbortError' });
        const res = await raceAbort(signal, invoke('airbot_external_request', { req: { method, url, headers, body: body ?? null } }));
        return { status: res.status, text: res.text };
    }
    return {
        post: (url, body, opts) => call('POST', url, body, opts),
        get: (url, opts) => call('GET', url, null, opts),
        stream: (url, body, opts) => streamChat({ invoke, listen, url, body, ...opts }),
    };
}

function raceAbort(signal, pending) {
    if (!signal) return pending;
    return new Promise((resolve, reject) => {
        const onAbort = () => reject(Object.assign(new Error(t('airbot.error.cancelled')), { name: 'AbortError' }));
        signal.addEventListener('abort', onAbort, { once: true });
        pending.then(
            v => { signal.removeEventListener('abort', onAbort); resolve(v); },
            e => { signal.removeEventListener('abort', onAbort); reject(e); },
        );
    });
}

let streamId = 1;

function abortError() {
    return Object.assign(new Error(t('airbot.error.cancelled')), { name: 'AbortError' });
}

function streamChat({ invoke, listen, url, body, signal, onChunk }) {
    if (!routeAllowed(url, { streamOnly: true })) return Promise.reject(new Error(`Unsupported external route: ${url}`));
    if (!listen) return Promise.reject(new Error('Streaming needs an event listener.'));
    if (signal?.aborted) return Promise.reject(abortError());
    const id = streamId++;
    const decoder = new TextDecoder();
    return new Promise(async (resolve, reject) => {
        const unlisteners = [];
        let settled = false;
        const finish = (fn, value) => {
            if (settled) return;
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            unlisteners.forEach(u => u?.());
            fn(value);
        };
        const onAbort = () => finish(reject, abortError());
        signal?.addEventListener('abort', onAbort, { once: true });
        const track = async (name, fn) => {
            const unlisten = await listen(name, fn);
            if (settled) unlisten?.(); else unlisteners.push(unlisten);
        };
        try {
            await track('airbot:external-chunk', payload => {
                if (payload?.id === id && !settled) onChunk?.(decoder.decode(new Uint8Array(payload.bytes), { stream: true }));
            });
            await track('airbot:external-end', payload => {
                if (payload?.id !== id) return;
                const rest = decoder.decode();
                if (rest) onChunk?.(rest);
                if (payload.error) finish(reject, new Error(payload.error));
                else finish(resolve, { status: payload.status });
            });
            if (settled) return;
            await invoke('airbot_external_stream', { id, req: { method: 'POST', url, headers: {}, body } });
        } catch (err) {
            finish(reject, err instanceof Error ? err : new Error(String(err)));
        }
    });
}
