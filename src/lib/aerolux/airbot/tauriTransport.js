// src/lib/aerolux/airbot/tauriTransport.js
// routes adapter HTTP calls through Tauri commands. the webview never reaches the model
// port; the rust side forwards chat bodies to the running local server
// limitation: an abort stops the UI waiting, but the native request runs to completion

const LOCAL_ROUTE = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

export function createTauriTransport(invoke) {
    return {
        async post(url, body, { signal } = {}) {
            if (!LOCAL_ROUTE.test(url) || !url.endsWith('/v1/chat/completions')) throw new Error(`Unsupported Airbot route: ${url}`);
            return raceAbort(signal, async () => {
                try {
                    const json = await invoke('airbot_chat', { body });
                    return { status: 200, text: JSON.stringify(json) };
                } catch (err) {
                    return { status: 503, text: JSON.stringify({ error: { message: String(err) } }) };
                }
            });
        },
        async get(url, { signal } = {}) {
            if (!LOCAL_ROUTE.test(url) || !url.endsWith('/health')) throw new Error(`Unsupported Airbot route: ${url}`);
            return raceAbort(signal, async () => {
                const status = await invoke('llama_server_status');
                return status?.status === 'ready'
                    ? { status: 200, text: '{"status":"ok"}' }
                    : { status: 503, text: '{"status":"unavailable"}' };
            });
        },
    };
}

function raceAbort(signal, fn) {
    if (signal?.aborted) return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
        const onAbort = () => reject(abortError());
        signal?.addEventListener('abort', onAbort, { once: true });
        fn().then(
            v => { signal?.removeEventListener('abort', onAbort); resolve(v); },
            e => { signal?.removeEventListener('abort', onAbort); reject(e); },
        );
    });
}

function abortError() {
    const e = new Error('aborted');
    e.name = 'AbortError';
    return e;
}
