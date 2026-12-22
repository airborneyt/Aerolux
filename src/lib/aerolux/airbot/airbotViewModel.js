// src/lib/aerolux/airbot/airbotViewModel.js
// view-model for the Airbot panel & effort controller
import { t, formatTime as formatLocaleTime } from '../../../stores/locale.svelte.js';

export const EFFORTS = Object.freeze(['advise', 'ideate', 'fix', 'autonomous']);

export const EFFORT_LABEL_KEYS = Object.freeze({
    advise: 'airbot.effort.advise', ideate: 'airbot.effort.ideate', fix: 'airbot.effort.fix', autonomous: 'airbot.effort.autonomous',
});

export function effortLabel(effort) {
    const key = EFFORT_LABEL_KEYS[effort];
    return key ? t(key) : (effort ?? '');
}

export function terminationLabel(termination) {
    const key = TERMINATION_KEYS[termination];
    return key ? t(key) : t('airbot.stopped');
}

export function renderReasonKeys(reasonKeys) {
    return (reasonKeys ?? []).map(r => t(r.key, r.params ?? {})).join('; ');
}
const SHIPPED_EFFORTS = Object.freeze(['advise', 'fix']);
const ALWAYS_ENABLED = new Set(['advise', 'ideate']);
const SOFT_GATED = new Set(['fix', 'autonomous']);

export function effortOptions({ provider = 'local', eligibility = null, overrides = {} } = {}) {
    return EFFORTS.filter(effort => SHIPPED_EFFORTS.includes(effort)).map(effort => {
        const labelKey = EFFORT_LABEL_KEYS[effort];
        const label = effortLabel(effort);
        if (ALWAYS_ENABLED.has(effort)) return { effort, label, labelKey, enabled: true, reason: null, canOverride: false, warn: false };
        if (provider === 'external') return { effort, label, labelKey, enabled: true, reason: null, canOverride: false, warn: false };
        if (eligibility?.eligible || overrides[effort]) {
            return { effort, label, labelKey, enabled: true, reason: null, canOverride: false, warn: !!overrides[effort] && !eligibility?.eligible };
        }
        const reasonKeys = eligibility?.reasonKeys?.length ? eligibility.reasonKeys
            : eligibility?.reasons?.length ? null
            : [{ key: 'airbot.effort.belowThreshold', params: {} }];
        const reasons = reasonKeys ? renderReasonKeys(reasonKeys) : eligibility.reasons.join('; ');
        return { effort, label, labelKey, enabled: false, reason: reasons, reasonKeys, canOverride: SOFT_GATED.has(effort), warn: false };
    });
}

export function overrideWarning(effort) {
    return t('airbot.overrideWarning', { effort: effortLabel(effort) });
}

export function externalWarning() {
    return t('airbot.externalWarning');
}

export function statusPill(session) {
    if (session.error) return { tone: 'error', text: t('airbot.status.failed', { error: session.error }) };
    if (session.runStatus === 'error') return { tone: 'error', text: session.message ?? t('airbot.status.failedSeeLog') };
    if (session.running) return { tone: 'busy', text: t('airbot.status.workingOn', { mode: effortLabel(session.mode) }) };
    if (session.runStatus === 'cancelled') return { tone: 'warn', text: t('airbot.status.stoppedByYou') };
    if (session.runStatus === 'stopped') return { tone: 'warn', text: terminationLabel(session.termination) };
    if (session.runStatus === 'completed') return { tone: 'ok', text: t('airbot.status.finished') };
    return { tone: 'idle', text: t('airbot.status.idle') };
}

export function primaryAction(mode, session) {
    if (session.running) return { kind: 'stop', label: t('airbot.stop'), enabled: true };
    const labelKeys = { advise: 'airbot.action.ask', ideate: 'airbot.action.generate', fix: 'airbot.action.repair', autonomous: 'airbot.start' };
    return { kind: 'start', label: t(labelKeys[mode] ?? 'airbot.start'), enabled: true };
}


const STATUS_TEXT_KEYS = {
    ok: 'airbot.candidate.statusReady',
    invalid: 'airbot.candidate.statusInvalid',
    failed: 'airbot.candidate.statusFailed',
};

export function candidateCardModel(candidate, { previewFrames = null } = {}) {
    const issues = (candidate.issues ?? []).filter(i => i.severity === 'error').map(i => i.message);
    const preview = candidate.preview ?? null;
    return {
        variationId: candidate.variationId,
        label: candidate.label,
        labelKey: candidate.labelKey ?? null,
        status: candidate.status,
        statusText: STATUS_TEXT_KEYS[candidate.status] ? t(STATUS_TEXT_KEYS[candidate.status]) : candidate.status,
        canLoad: candidate.status === 'ok',
        loadReason: candidate.status === 'ok' ? null : (STATUS_TEXT_KEYS[candidate.status] ? t(STATUS_TEXT_KEYS[candidate.status]) : t('airbot.candidate.notLoadable')),
        issues: issues.slice(0, 3),
        moreIssues: Math.max(0, issues.length - 3),
        litPercent: preview ? Math.round(preview.litFraction * 100) : 0,
        looksConstant: preview ? preview.looksConstant : false,
        frameCount: previewFrames ?? preview?.frames?.length ?? 0,
        summary: candidate.summary ?? null,
        diffLines: candidate.diff ? (candidate.diff.length ? candidate.diff : [t('airbot.candidate.noChange')]) : [],
        diffEntries: candidate.diffEntries?.length ? candidate.diffEntries
            : candidate.diff?.length ? candidate.diff.map(text => ({ text }))
            : candidate.diff ? [{ key: 'airbot.candidate.noChange', params: {} }] : [],
        error: candidate.error?.message ?? candidate.error ?? null,
    };
}

export function candidateRowModel(count, { scrollLeft = 0, viewportWidth = 0, cardWidth = 228, gap = 12, overscan = 1 } = {}) {
    const step = cardWidth + gap;
    const first = Math.max(0, Math.floor(scrollLeft / step) - overscan);
    const last = Math.min(count - 1, Math.ceil((scrollLeft + viewportWidth) / step) + overscan);
    const visible = [];
    for (let i = first; i <= last && i < count; i++) visible.push(i);
    const offscreen = [];
    for (let i = 0; i < count; i++) if (i < first || i > last) offscreen.push(i);
    return {
        total: count,
        visible,
        offscreen,
        spacerBefore: first * step,
        spacerAfter: Math.max(0, (count - 1 - last) * step),
        totalWidth: count > 0 ? count * cardWidth + (count - 1) * gap : 0,
    };
}


export function fixPreviewModel(fix) {
    if (!fix) return { headline: t('airbot.fix.noFix'), headlineKey: 'airbot.fix.noFix', headlineParams: {}, repairs: [], repairEntries: [], diffLines: [], diffEntries: [], validationLine: '', validationKey: null, validationParams: {}, canApply: false, applyReason: t('airbot.fix.noFixToApply'), errors: [], references: [] };
    const errors = fix.validation.issues.filter(i => i.severity === 'error').map(i => i.message);
    return {
        headline: fix.summary.headline,
        headlineKey: fix.summary.headlineKey ?? null,
        headlineParams: fix.summary.headlineParams ?? {},
        repairs: fix.summary.repairs,
        repairEntries: fix.summary.repairEntries ?? (fix.summary.repairs ?? []).map(text => ({ text })),
        diffLines: fix.summary.diff,
        diffEntries: fix.summary.diffEntries ?? (fix.summary.diff ?? []).map(text => ({ text })),
        validationLine: fix.summary.validation,
        validationKey: fix.summary.validationKey ?? null,
        validationParams: fix.summary.validationParams ?? {},
        canApply: fix.validation.valid,
        applyReason: fix.validation.valid ? null : t('airbot.fix.remainingErrors'),
        errors,
        references: (fix.references ?? []).filter(r => r && r.docPath),
        modelSummary: fix.summary.modelSummary || null,
    };
}


export function completionModel(run) {
    if (!run) return null;
    const c = run.completion;
    return {
        headline: c.headline,
        headlineKey: c.headlineKey ?? null,
        headlineParams: c.headlineParams ?? {},
        lines: c.lines,
        lineEntries: c.lineEntries ?? (c.lines ?? []).map(text => ({ text })),
        blocking: c.blockingIssues,
        canLoad: c.canCommit,
        loadLabel: t('airbot.loadResult'),
        loadReason: c.canCommit ? null : (run.status === 'cancelled' ? t('airbot.run.cancelledCannotLoad') : t('airbot.run.blockingFirst')),
        dismissLabel: t('airbot.dismiss'),
    };
}


export function divergenceMessage(reason, message = null) {
    switch (reason) {
        case 'diverged': return t('airbot.divergence.diverged');
        case 'level_missing': return t('airbot.divergence.level_missing');
        case 'invalid': return t('airbot.divergence.invalid');
        case 'not_loadable': return t('airbot.divergence.not_loadable');
        case 'not_committable': return t('airbot.divergence.not_committable');
        case 'not_found': return t('airbot.divergence.not_found');
        case 'no_fix': return t('airbot.divergence.no_fix');
        case 'not_available': return t('airbot.divergence.not_found');
        default: return message ?? t('airbot.divergence.default');
    }
}


function timeLabel(ts, format) {
    return format ? format(ts) : formatLocaleTime(ts);
}

function activityLabelFor(type, d) {
    switch (type) {
        case 'run_started': return { key: 'airbot.activity.runStarted', params: {} };
        case 'turn_started': return { key: 'airbot.activity.turn', params: { turn: d.turn } };
        case 'model_response': return d.toolCalls?.length
            ? { key: 'airbot.activity.modelRequestedToolCalls', params: { count: d.toolCalls.length } }
            : { key: 'airbot.activity.modelReplied', params: {} };
        case 'tool_result': return { key: d.ok ? 'airbot.activity.toolApplied' : 'airbot.activity.toolRejected', params: { tool: d.tool } };
        case 'model_retry': return { key: 'airbot.activity.retrying', params: { attempt: d.attempt } };
        case 'capability_refused': return { key: 'airbot.activity.capabilityRefused', params: {} };
        case 'run_finished': return { key: 'airbot.activity.finished', params: { status: d.status, termination: d.termination } };
        default: return null;
    }
}

// Redaction already happened in activityLog; no thinking text here
export function activityEntries(entries, { limit = 200, formatTime = null } = {}) {
    return entries.slice(-limit).map(e => {
        const d = e.data ?? {};
        const kl = activityLabelFor(e.type, d);
        const label = kl ? t(kl.key, kl.params) : e.type;
        const detail = e.type === 'tool_result' && !d.ok ? d.reason ?? null : null;
        const text = e.type === 'model_response' && d.text ? String(d.text) : null;
        const tone = e.type === 'tool_result' && !d.ok ? 'warn'
            : e.type === 'run_finished' ? (d.status === 'completed' ? 'ok' : d.status === 'error' ? 'error' : 'warn')
            : 'idle';
        return { id: e.id, timestamp: e.timestamp, time: timeLabel(e.timestamp, formatTime), label, labelKey: kl?.key ?? null, labelParams: kl?.params ?? {}, detail, text, tone, runId: e.runId };
    });
}

export function adviseView(advise) {
    if (!advise) return null;
    const findings = (advise.findings ?? []).map(f => (typeof f === 'string' ? f : (f.message ?? f.text ?? '')));
    return {
        answer: advise.summary ?? null,
        findings,
        graphUnchanged: advise.graphUnchanged !== false,
        status: advise.status,
        references: (advise.references ?? []).filter(r => r && r.docPath),
        insufficient: advise.insufficient ?? null,
        knowledge: advise.knowledge ?? null,
        liveContextHighlights: advise.liveContextHighlights ?? [],
    };
}

export function clampPanelHeight(height, { min = 160, max = 520 } = {}) {
    return Math.min(max, Math.max(min, Math.round(height)));
}

export function gradientDefId(instanceId) {
    const escaped = String(instanceId).replace(/[^A-Za-z0-9-]|_/g, c => `_${c.charCodeAt(0).toString(16)}_`);
    return `airbot-grad-${escaped}`;
}

export const AUTONOMOUS_LIMIT_BOUNDS = Object.freeze({
    maxTurns: [1, 24],
    maxBranchesPerFork: [1, 3],
    maxTotalEvaluations: [1, 48],
    noProgressPatience: [1, 5],
});

export function clampLimit(key, value) {
    const bounds = AUTONOMOUS_LIMIT_BOUNDS[key];
    if (!bounds) return null;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return null;
    return Math.min(bounds[1], Math.max(bounds[0], n));
}

export function alternativesModel(run) {
    if (!run?.alternatives?.length) return [];
    const rows = [];
    for (const fork of run.alternatives) {
        for (const b of fork.branches) {
            const isWinner = fork.winnerIndex === b.index;
            rows.push({
                forkIndex: fork.forkIndex,
                branchIndex: b.index,
                label: t('airbot.alternative.label', { fork: fork.forkIndex, branch: b.index }),
                isWinner,
                valid: !!b.valid,
                scoreText: b.score == null ? t('airbot.alternative.notScored') : t('airbot.alternative.score', { score: b.score }),
                justification: b.justification ?? '',
                canLoad: run.status === 'completed' && !!b.valid && !!b.changed,
                loadReason: run.status !== 'completed' ? t('airbot.alternative.onlyFinished')
                    : !b.valid ? t('airbot.alternative.hasErrors')
                    : !b.changed ? t('airbot.alternative.noChange') : null,
            });
        }
    }
    return rows;
}

export function clampPillPosition(pos, bounds, size) {
    const maxX = Math.max(0, bounds.width - size.width);
    const maxY = Math.max(0, bounds.height - size.height);
    return { x: Math.min(maxX, Math.max(0, pos.x)), y: Math.min(maxY, Math.max(0, pos.y)) };
}

export const TERMINATION_KEYS = Object.freeze({
    maxTurns: 'airbot.termination.maxTurns', noProgress: 'airbot.termination.noProgress', budget: 'airbot.termination.budget', unresolved: 'airbot.termination.unresolved',
    maxToolCalls: 'airbot.termination.maxToolCalls', mutationBudget: 'airbot.termination.mutationBudget', maxTotalEvaluations: 'airbot.termination.maxTotalEvaluations',
});

export function pillHeadline(v) {
    if (!v) return '';
    if (v.runStatus === 'stopped') return terminationLabel(v.termination);
    return statusPill(v).text;
}
