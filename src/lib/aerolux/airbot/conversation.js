// src/lib/aerolux/airbot/conversation.js
// unified conversation history helpers

export const HISTORY_STORAGE_KEY = 'aerolux.airbot.conversation.v1';
export const MAX_HISTORY_ENTRIES = 40;
export const PROMPT_HISTORY_TURNS = 6;

const MODES = new Set(['advise', 'ideate', 'fix', 'autonomous']);

function plainText(value) {
    return typeof value === 'string' ? value : '';
}

export function createHistoryId(prefix = 'turn') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitiseHistory(raw, { max = MAX_HISTORY_ENTRIES } = {}) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        if (item.role !== 'user' && item.role !== 'assistant') continue;
        const text = plainText(item.text).slice(0, 8000);
        if (!text.trim()) continue;
        out.push({
            id: typeof item.id === 'string' ? item.id : createHistoryId(item.role),
            role: item.role,
            text,
            timestamp: Number.isFinite(item.timestamp) ? item.timestamp : Date.now(),
            mode: MODES.has(item.mode) ? item.mode : null,
            status: typeof item.status === 'string' ? item.status : null,
            runId: typeof item.runId === 'string' ? item.runId : null,
            insufficient: !!item.insufficient,
            references: Array.isArray(item.references) ? item.references.filter(r => r && typeof r.docPath === 'string').slice(0, 4).map(r => ({
                n: Number.isFinite(r.n) ? r.n : null,
                docPath: r.docPath,
                docId: typeof r.docId === 'string' ? r.docId : r.docPath.replace(/\.md$/, ''),
                title: typeof r.title === 'string' ? r.title : r.docPath,
                heading: typeof r.heading === 'string' ? r.heading : null,
                category: typeof r.category === 'string' ? r.category : null,
                nodeId: typeof r.nodeId === 'string' ? r.nodeId : null,
            })) : [],
            actions: Array.isArray(item.actions) ? item.actions.filter(a => a && typeof a.id === 'string' && typeof a.type === 'string').slice(0, 6).map(a => ({
                id: a.id,
                type: a.type,
                label: typeof a.label === 'string' ? a.label : a.type,
                reason: typeof a.reason === 'string' ? a.reason : '',
                args: a.args && typeof a.args === 'object' ? a.args : {},
            })) : [],
            findings: Array.isArray(item.findings) ? item.findings.map(f => plainText(f)).filter(Boolean).slice(0, 8) : [],
        });
    }
    return out.slice(-max);
}

export function appendHistory(history, entry, { max = MAX_HISTORY_ENTRIES } = {}) {
    return sanitiseHistory([...(history ?? []), entry], { max });
}

export function loadHistoryFromStorage(storage, key = HISTORY_STORAGE_KEY) {
    if (!storage || typeof storage.getItem !== 'function') return [];
    try {
        return sanitiseHistory(JSON.parse(storage.getItem(key) ?? '[]'));
    } catch {
        return [];
    }
}

export function saveHistoryToStorage(storage, history, key = HISTORY_STORAGE_KEY) {
    if (!storage || typeof storage.setItem !== 'function') return false;
    try {
        storage.setItem(key, JSON.stringify(sanitiseHistory(history)));
        return true;
    } catch {
        return false;
    }
}

export function historyForPrompt(history, { limit = PROMPT_HISTORY_TURNS, maxCharsPerEntry = 480 } = {}) {
    const recent = sanitiseHistory(history).slice(-limit);
    if (!recent.length) return '';
    const lines = ['Recent conversation history (most recent last; use it to resolve follow-up references):'];
    for (const item of recent) {
        const role = item.role === 'user' ? 'User' : 'Airbot';
        const text = item.text.replace(/\s+/g, ' ').trim().slice(0, maxCharsPerEntry);
        lines.push(`${role}: ${text}`);
    }
    return lines.join('\n');
}

export function historySummaryForModel(history) {
    const recent = sanitiseHistory(history).slice(-PROMPT_HISTORY_TURNS);
    return recent.map(item => ({ role: item.role, text: item.text.slice(0, 1200) }));
}
