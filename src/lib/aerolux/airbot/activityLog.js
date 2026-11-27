// src/lib/aerolux/airbot/activityLog.js
// structured activity log; redacts credentials before storing

const SENSITIVE_KEY = /^(apikey|api_key|authorization|bearer|secret|password)$/i;
const BEARER_TEXT = /Bearer\s+[A-Za-z0-9._\-]+/g;

export function redact(value, depth = 0) {
    if (depth > 8) return '[truncated]';
    if (typeof value === 'string') return value.replace(BEARER_TEXT, 'Bearer [redacted]');
    if (Array.isArray(value)) return value.map(v => redact(v, depth + 1));
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value).map(([k, v]) => [k, SENSITIVE_KEY.test(k) ? '[redacted]' : redact(v, depth + 1)]),
        );
    }
    return value;
}

export function createActivityLog({ now = () => Date.now() } = {}) {
    const entries = [];
    const listeners = new Set();
    let seq = 0;

    return {
        record(type, runId, data = {}) {
            const entry = { id: `act_${++seq}`, seq, timestamp: now(), type, runId, data: redact(data) };
            entries.push(entry);
            for (const fn of listeners) fn(entry);
            return entry;
        },
        subscribe(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        },
        list(runId = null) {
            return runId ? entries.filter(e => e.runId === runId) : [...entries];
        },
        clear() { entries.length = 0; },
    };
}