// src/lib/aerolux/airbot/threadModel.js

import { hasResultFor } from './layoutPlan.js';

// the chat window's timeline for the current run, in reading order
export function buildThread(v, { goal = null } = {}) {
    if (!v) return [];
    const items = [];
    if (goal) items.push({ kind: 'goal', text: goal });
    if (v.liveThinking) items.push({ kind: 'thinking', text: v.liveThinking, live: !!v.running });
    for (const a of v.activity ?? []) {
        items.push({ kind: 'step', id: a.id, tone: a.tone, label: a.label, detail: a.detail ?? null, text: a.text ?? null, time: a.time });
    }
    if (v.mode === 'ideate' && (v.candidates?.length ?? 0) > 0) items.push({ kind: 'candidates', count: v.candidates.length });
    if (hasResultFor(v)) items.push({ kind: 'result', mode: v.mode });
    return items;
}
