// src/lib/aerolux/airbot/threadModel.js

import { hasResultFor } from './layoutPlan.js';

export function buildThread(v, { goal = null } = {}) {
    if (!v) return [];
    const items = [];
    for (const entry of v.history ?? []) {
        if (!entry || (entry.role !== 'user' && entry.role !== 'assistant')) continue;
        if (entry.role === 'assistant' && v.runId && entry.runId === v.runId && hasResultFor(v)) continue;
        if (entry.role === 'user' && goal && v.runId && entry.runId === v.runId && entry.text === goal) continue;
        items.push({
            kind: entry.role === 'user' ? 'history-user' : 'history-assistant',
            id: entry.id,
            text: entry.text,
            mode: entry.mode ?? null,
            timestamp: entry.timestamp ?? null,
            status: entry.status ?? null,
            insufficient: !!entry.insufficient,
            references: entry.references ?? [],
            actions: entry.actions ?? [],
            findings: entry.findings ?? [],
        });
    }
    if (goal) items.push({ kind: 'goal', text: goal });
    if (v.liveThinking) items.push({ kind: 'thinking', text: v.liveThinking, live: !!v.running });
    for (const a of v.activity ?? []) {
        items.push({ kind: 'step', id: a.id, tone: a.tone, label: a.label, labelKey: a.labelKey ?? null, labelParams: a.labelParams ?? {}, detail: a.detail ?? null, text: a.text ?? null, time: a.time, timestamp: a.timestamp ?? null });
    }
    if (v.mode === 'ideate' && (v.candidates?.length ?? 0) > 0) items.push({ kind: 'candidates', count: v.candidates.length });
    if (hasResultFor(v)) items.push({ kind: 'result', mode: v.mode });
    return items;
}
