// src/lib/aerolux/airbot/httpTransport.js
// default fetch-backed transport. adapters take this as an injected dependency

export function createHttpTransport(fetchImpl = globalThis.fetch) {
    return {
        async post(url, body, { headers = {}, signal } = {}) {
            const res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
            return { status: res.status, text: await res.text() };
        },
        async get(url, { headers = {}, signal } = {}) {
            const res = await fetchImpl(url, { method: 'GET', headers, signal });
            return { status: res.status, text: await res.text() };
        },
    };
}
