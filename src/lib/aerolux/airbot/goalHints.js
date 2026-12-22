// src/lib/aerolux/airbot/goalHints.js
// names in the goal that match a registered node are pointed out to the model

import enCatalog from '../i18n/locales/en.json' with { type: 'json' };
import { t } from '../../../stores/locale.svelte.js';

const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function nodeHintsForGoal(goal, defs) {
    const text = String(goal ?? '').toLowerCase();
    if (!text || !defs) return '';
    const hits = [];
    for (const def of Object.values(defs)) {
        if (def.internal) continue;
        const enLabel = (def.labelKey ? enCatalog[def.labelKey] : undefined) ?? def.label;
        const localLabel = def.labelKey ? t(def.labelKey) : def.label;
        const matched = [enLabel, localLabel].some(name =>
            name && name.length >= 4 && new RegExp(`\\b${escapeRegex(name.toLowerCase())}\\b`).test(text));
        if (!matched) continue;
        hits.push({ id: def.id, label: enLabel ?? localLabel ?? def.id });
    }
    if (!hits.length) return '';
    return `The goal names these nodes: ${hits.map(d => `${d.label} (nodeId "${d.id}")`).join(', ')}. Use them if they fit the goal.`;
}
