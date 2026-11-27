// src/lib/aerolux/airbot/goalHints.js
// names in the goal that match a registered node are pointed out to the model

const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function nodeHintsForGoal(goal, defs) {
    const text = String(goal ?? '').toLowerCase();
    if (!text || !defs) return '';
    const hits = [];
    for (const def of Object.values(defs)) {
        if (def.internal || !def.label) continue;
        const name = def.label.toLowerCase();
        if (name.length < 4) continue;
        if (new RegExp(`\\b${escapeRegex(name)}\\b`).test(text)) hits.push(def);
    }
    if (!hits.length) return '';
    return `The goal names these nodes: ${hits.map(d => `${d.label} (nodeId "${d.id}")`).join(', ')}. Use them if they fit the goal.`;
}
