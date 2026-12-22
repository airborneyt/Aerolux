// src/lib/aerolux/airbot/actions.js
// user-confirmed actions proposed by Airbot

import { getDocument, loadCorpus } from './knowledge/retrieval.js';

export const ACTION_TYPES = Object.freeze([
    'open_docs',
    'open_settings',
    'open_fix_mode',
]);

export const SETTINGS_SECTIONS = Object.freeze(['general', 'editor', 'airbot', 'sound', 'storage', 'about']);

const MAX_ACTIONS = 4;

export function normaliseProposedAction(raw, { index = 0 } = {}) {
    if (!raw || typeof raw !== 'object') return null;
    if (!ACTION_TYPES.includes(raw.type)) return null;
    const args = raw.args && typeof raw.args === 'object' ? raw.args : {};
    const reason = typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 240) : '';

    if (raw.type === 'open_docs') {
        const docPath = typeof args.docPath === 'string' ? args.docPath : (typeof raw.docPath === 'string' ? raw.docPath : null);
        if (!docPath || !getDocument(docPath)) return null;
        const doc = getDocument(docPath);
        const heading = typeof args.heading === 'string' ? args.heading.slice(0, 120) : null;
        return {
            id: `act_${raw.type}_${doc.id}_${index}`.replace(/[^a-zA-Z0-9_-]/g, '_'),
            type: 'open_docs',
            args: { docPath: doc.path, heading },
            label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 80) : `Open ${doc.title}`,
            reason,
        };
    }

    if (raw.type === 'open_settings') {
        const section = SETTINGS_SECTIONS.includes(args.section) ? args.section : 'general';
        const labels = {
            general: 'General', editor: 'Editor defaults', airbot: 'Airbot settings',
            sound: 'Sound and haptics', storage: 'Storage', about: 'About and updates',
        };
        return {
            id: `act_open_settings_${section}_${index}`,
            type: 'open_settings',
            args: { section },
            label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 80) : `Open ${labels[section]} settings`,
            reason,
        };
    }

    if (raw.type === 'open_fix_mode') {
        return {
            id: `act_open_fix_mode_${index}`,
            type: 'open_fix_mode',
            args: {},
            label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 80) : 'Switch to Fix',
            reason,
        };
    }
    return null;
}

export function dedupeActions(actions) {
    const out = [];
    const seen = new Set();
    for (const action of actions ?? []) {
        const key = `${action.type}:${JSON.stringify(action.args ?? {})}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...action, id: `${action.id}_${out.length}` });
        if (out.length >= MAX_ACTIONS) break;
    }
    return out;
}

export function suggestActions({ question = '', knowledge = null, findings = [], live = null } = {}) {
    const raw = [];
    const q = String(question ?? '').toLowerCase();

    if (knowledge?.confident && knowledge.references?.length) {
        const top = knowledge.references[0];
        raw.push({
            type: 'open_docs',
            args: { docPath: top.docPath, heading: top.heading },
            label: `Read ${top.title.replace(/\s+node$/i, '')}`,
            reason: 'Open the matching offline documentation page.',
        });
    }

    if (/\b(setting|settings|theme|accent|transparency|motion|animation|language|locale|default editor|velocity steps|sound|volume|storage|preset|folder|update|version|about|launchpad)\b/i.test(q)) {
        let section = 'general';
        if (/\b(airbot|provider|model|endpoint|sampling)\b/i.test(q)) section = 'airbot';
        else if (/\b(sound|volume|audio|haptic|ost|soundtrack)\b/i.test(q)) section = 'sound';
        else if (/\b(storage|preset|folder|project location|export backup|import backup)\b/i.test(q)) section = 'storage';
        else if (/\b(update|version|about|reset all settings)\b/i.test(q)) section = 'about';
        else if (/\b(default editor|velocity steps|velocity algorithm|velocity easing|kinetic bpm|duration|time division|default palette)\b/i.test(q)) section = 'editor';
        raw.push({
            type: 'open_settings',
            args: { section },
            label: `Open ${section === 'general' ? 'General' : section === 'airbot' ? 'Airbot' : section === 'editor' ? 'Editor defaults' : section === 'sound' ? 'Sound' : section === 'storage' ? 'Storage' : 'About'} settings`,
            reason: 'Inspect or change the matching setting.',
        });
    }

    const errorCount = findings.filter(f => /error/i.test(String(f)) || (typeof f === 'object' && f.severity === 'error')).length
        || live?.validation?.errorCount || 0;
    if (errorCount > 0 && /\b(fix|repair|error|errors|invalid|broken|problem|warning|validate|validation)\b/i.test(q)) {
        raw.push({
            type: 'open_fix_mode',
            args: {},
            label: 'Review in Fix mode',
            reason: `${errorCount} validation error(s) can be repaired in Fix mode; nothing changes until you apply it.`,
        });
    }

    const normalised = raw.map((action, index) => normaliseProposedAction(action, { index })).filter(Boolean);
    return dedupeActions(normalised);
}

// execute a proposed action only with user confirmation
export async function executeControlledAction(action, { confirmed = false, handlers = {} } = {}) {
    if (!action || typeof action !== 'object') return { ok: false, reason: 'invalid_action' };
    if (!confirmed) return { ok: false, reason: 'confirmation_required' };
    if (!ACTION_TYPES.includes(action.type)) return { ok: false, reason: 'unallowed_action' };
    const args = action.args && typeof action.args === 'object' ? action.args : {};
    if (action.type === 'open_docs') await loadCorpus();

    try {
        if (action.type === 'open_docs') {
            if (!args.docPath || !getDocument(args.docPath)) return { ok: false, reason: 'unknown_document' };
            const result = await handlers.openDocs?.(args.docPath, args.heading ?? null);
            return result === false ? { ok: false, reason: 'unavailable' } : { ok: true };
        }
        if (action.type === 'open_settings') {
            const section = SETTINGS_SECTIONS.includes(args.section) ? args.section : 'general';
            const result = await handlers.openSettings?.(section);
            return result === false ? { ok: false, reason: 'unavailable' } : { ok: true };
        }
        if (action.type === 'open_fix_mode') {
            const result = await handlers.openFixMode?.();
            return result === false ? { ok: false, reason: 'unavailable' } : { ok: true };
        }
    } catch (err) {
        return { ok: false, reason: err?.message ?? 'action_failed' };
    }
    return { ok: false, reason: 'unallowed_action' };
}

export function parseActionFromTool(args, { index = 0 } = {}) {
    if (!args || typeof args !== 'object') return null;
    const type = typeof args.type === 'string' ? args.type : null;
    const actionArgs = args.args && typeof args.args === 'object' ? { ...args.args } : {};
    if (type === 'open_docs' && typeof args.docPath === 'string' && !actionArgs.docPath) actionArgs.docPath = args.docPath;
    if (type === 'open_settings' && typeof args.section === 'string' && !actionArgs.section) actionArgs.section = args.section;
    return normaliseProposedAction({ type, args: actionArgs, reason: args.reason, label: args.label }, { index });
}
