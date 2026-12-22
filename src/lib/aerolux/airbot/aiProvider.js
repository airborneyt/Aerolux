// src/lib/aerolux/airbot/aiProvider.js
// global ai provider settings: normalisation, the warning at a provider
// transition, and factory for airbot sessions
import { createLocalAdapter } from './localAdapter.js';
import { createExternalAdapter } from './externalAdapter.js';
import { AirbotError, ERROR_CODES } from './errors.js';

export const LOCAL_SAMPLING_DEFAULTS = Object.freeze({
    temperature: 0.4, top_p: 0.95, top_k: 40, min_p: 0.05,
    repeat_penalty: 1.1, presence_penalty: 0, frequency_penalty: 0,
});

export const LOCAL_SAMPLING_RANGES = Object.freeze({
    temperature: [0, 2], top_p: [0, 1], top_k: [0, 200], min_p: [0, 1],
    repeat_penalty: [1, 2], presence_penalty: [-2, 2], frequency_penalty: [-2, 2],
});

export const AI_DEFAULTS = Object.freeze({
    provider: 'local',
    external: Object.freeze({ baseUrl: '', model: '' }),
    local: Object.freeze({ sampling: { ...LOCAL_SAMPLING_DEFAULTS } }),
});

function cleanSampling(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    for (const [key, [min, max]] of Object.entries(LOCAL_SAMPLING_RANGES)) {
        const n = Number(r[key]);
        const v = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : LOCAL_SAMPLING_DEFAULTS[key];
        out[key] = key === 'top_k' ? Math.round(v) : v;
    }
    return out;
}

const PROVIDERS = ['local', 'external'];

export function normaliseAiSettings(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const ext = r.external && typeof r.external === 'object' ? r.external : {};
    const loc = r.local && typeof r.local === 'object' ? r.local : {};
    return {
        provider: PROVIDERS.includes(r.provider) ? r.provider : AI_DEFAULTS.provider,
        external: {
            baseUrl: typeof ext.baseUrl === 'string' ? ext.baseUrl.trim() : '',
            model: typeof ext.model === 'string' ? ext.model.trim() : '',
        },
        local: { sampling: cleanSampling(loc.sampling) },
    };
}

// mirrors the Rust forwarder: HTTPS anywhere, plain HTTP only to a
// loopback/private/LAN host
function externalHostIsLocal(hostname) {
    const host = hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
    if (host.startsWith('[') && host.endsWith(']')) {
        const v6 = host.slice(1, -1);
        return v6 === '::1' || v6 === '::' || /^(fc|fd)/i.test(v6);
    }
    if (host.includes(':')) {
        return host === '::1' || host === '::' || /^(fc|fd)/i.test(host);
    }
    const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (m) {
        const [a, b] = m.slice(1).map(Number);
        if (m.slice(1).some(n => Number(n) > 255)) return false;
        return a === 127 || a === 10 || a === 0
            || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168)
            || (a === 169 && b === 254)
            || (a === 100 && b >= 64 && b <= 127);
    }
    return !host.includes('.');
}

export function validateExternal(external) {
    const errors = [];
    let url = null;
    try { url = new URL(external.baseUrl); } catch { /* handled below */ }
    const urlOk = url
        && (url.protocol === 'https:' || (url.protocol === 'http:' && externalHostIsLocal(url.hostname)))
        && !url.username && !url.password && !url.search && !url.hash;
    if (!urlOk) errors.push('Base URL must start with http:// or https://.');
    if (!external.model) errors.push('Model name is required.');
    return { ok: errors.length === 0, errors };
}

export function applyProviderChange(current, provider) {
    const before = normaliseAiSettings(current);
    const next = normaliseAiSettings({ ...before, provider });
    return { settings: next, warn: next.provider === 'external' && before.provider !== 'external' };
}

export function localRuntimeRequired(raw) {
    return normaliseAiSettings(raw).provider === 'local';
}

export function redactAiSettings(raw) {
    return normaliseAiSettings(raw);
}

// fallback function that moves keys saved in settings to system keychain
export function legacyApiKeyFrom(raw) {
    const key = raw?.external?.apiKey;
    return typeof key === 'string' && key.trim() ? key.trim() : null;
}

export function createAiProvider(raw, { transport, localBaseUrl, grammar = null, contextWindow = 16384, thinking = false } = {}) {
    const s = normaliseAiSettings(raw);
    if (s.provider === 'external') {
        const v = validateExternal(s.external);
        if (!v.ok) throw new AirbotError(ERROR_CODES.PROVIDER_ERROR, v.errors.join(' '));
        return createExternalAdapter({
            baseUrl: s.external.baseUrl,
            model: s.external.model,
            transport,
            contextWindow,
        });
    }
    return createLocalAdapter({ baseUrl: localBaseUrl, transport, grammar, contextWindow, thinking, sampling: s.local.sampling });
}

export async function loadAiSettings(store) {
    return normaliseAiSettings(await store.get('ai'));
}

export async function saveAiSettings(store, raw) {
    const s = normaliseAiSettings(raw);
    await store.set('ai', s);
    await store.save?.();
    return s;
}
