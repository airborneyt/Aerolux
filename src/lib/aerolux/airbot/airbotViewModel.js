// src/lib/aerolux/airbot/airbotViewModel.js
// view-model for the Airbot panel & effort controller

export const EFFORTS = Object.freeze(['advise', 'ideate', 'fix', 'autonomous']);

export const EFFORT_LABELS = Object.freeze({
    advise: 'Advise', ideate: 'Ideate', fix: 'Fix', autonomous: 'Autonomous',
});
const SHIPPED_EFFORTS = Object.freeze(['advise', 'fix']);
const ALWAYS_ENABLED = new Set(['advise', 'ideate']);
const SOFT_GATED = new Set(['fix', 'autonomous']);

/**
    the effort selector. on a local model gated levels can be overriden, and bypassed entirely on external models
*/
export function effortOptions({ provider = 'local', eligibility = null, overrides = {} } = {}) {
    return EFFORTS.filter(effort => SHIPPED_EFFORTS.includes(effort)).map(effort => {
        const label = EFFORT_LABELS[effort];
        if (ALWAYS_ENABLED.has(effort)) return { effort, label, enabled: true, reason: null, canOverride: false, warn: false };
        if (provider === 'external') return { effort, label, enabled: true, reason: null, canOverride: false, warn: false };
        if (eligibility?.eligible || overrides[effort]) {
            return { effort, label, enabled: true, reason: null, canOverride: false, warn: !!overrides[effort] && !eligibility?.eligible };
        }
        const reasons = eligibility?.reasons?.length ? eligibility.reasons.join('; ') : 'Below the measured threshold for this hardware.';
        return { effort, label, enabled: false, reason: reasons, canOverride: SOFT_GATED.has(effort), warn: false };
    });
}

export function overrideWarning(effort) {
    return `${EFFORT_LABELS[effort]} on this hardware may be slow or unreliable. Results are not guaranteed.`;
}

export function externalWarning() {
    return 'An external provider now determines capability and reliability for Airbot.';
}

/**
    single status line. session: {running, mode, runStatus, termination, error}
*/
export function statusPill(session) {
    if (session.error) return { tone: 'error', text: `Failed: ${session.error}` };
    if (session.runStatus === 'error') return { tone: 'error', text: session.message ?? 'Failed. See the activity log.' };
    if (session.running) return { tone: 'busy', text: `Working on ${EFFORT_LABELS[session.mode] ?? session.mode}…` };
    if (session.runStatus === 'cancelled') return { tone: 'warn', text: 'Stopped by you' };
    if (session.runStatus === 'stopped') return { tone: 'warn', text: `Stopped: ${session.termination}` };
    if (session.runStatus === 'completed') return { tone: 'ok', text: 'Finished' };
    return { tone: 'idle', text: 'Idle' };
}

/** context-appropriate action button for the current mode */
export function primaryAction(mode, session) {
    if (session.running) return { kind: 'stop', label: 'Stop', enabled: true };
    const labels = { advise: 'Ask', ideate: 'Generate', fix: 'Repair', autonomous: 'Start' };
    return { kind: 'start', label: labels[mode] ?? 'Start', enabled: true };
}

// candidate row

const STATUS_TEXT = {
    ok: 'Ready to load',
    invalid: 'Invalid: cannot load',
    failed: 'Failed to generate',
};

export function candidateCardModel(candidate, { previewFrames = null } = {}) {
    const issues = (candidate.issues ?? []).filter(i => i.severity === 'error').map(i => i.message);
    const preview = candidate.preview ?? null;
    return {
        variationId: candidate.variationId,
        label: candidate.label,
        status: candidate.status,
        statusText: STATUS_TEXT[candidate.status] ?? candidate.status,
        canLoad: candidate.status === 'ok',
        loadReason: candidate.status === 'ok' ? null : (STATUS_TEXT[candidate.status] ?? 'Not loadable'),
        issues: issues.slice(0, 3),
        moreIssues: Math.max(0, issues.length - 3),
        litPercent: preview ? Math.round(preview.litFraction * 100) : 0,
        looksConstant: preview ? preview.looksConstant : false,
        frameCount: previewFrames ?? preview?.frames?.length ?? 0,
        summary: candidate.summary ?? null,
        diffLines: candidate.diff ? (candidate.diff.length ? candidate.diff : ['No change to the graph']) : [],
        error: candidate.error ?? null,
    };
}

/**
    which candidate cards are on screen in the horizontal row. off-screen cards are
    reported so their preview loops can be paused and unsubscribed from the shared ticker
*/
export function candidateRowModel(count, { scrollLeft = 0, viewportWidth = 0, cardWidth = 220, gap = 12, overscan = 1 } = {}) {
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

// fix preview

export function fixPreviewModel(fix) {
    if (!fix) return { headline: 'No fix', repairs: [], diffLines: [], validationLine: '', canApply: false, applyReason: 'No fix to apply.', errors: [] };
    const errors = fix.validation.issues.filter(i => i.severity === 'error').map(i => i.message);
    return {
        headline: fix.summary.headline,
        repairs: fix.summary.repairs,
        diffLines: fix.summary.diff,
        validationLine: fix.summary.validation,
        canApply: fix.validation.valid,
        applyReason: fix.validation.valid ? null : 'Remaining validation errors must be fixed first.',
        errors,
        modelSummary: fix.summary.modelSummary || null,
    };
}

// completion

export function completionModel(run) {
    if (!run) return null;
    const c = run.completion;
    return {
        headline: c.headline,
        lines: c.lines,
        blocking: c.blockingIssues,
        canLoad: c.canCommit,
        loadLabel: 'Load result',
        loadReason: c.canCommit ? null : (run.status === 'cancelled' ? 'A cancelled run cannot be loaded.' : 'Blocking issues must be resolved first.'),
        dismissLabel: 'Dismiss',
    };
}

// messages for refused loads and applies

export function divergenceMessage(reason, message = null) {
    switch (reason) {
        case 'diverged': return 'The graph, or the level you are viewing, changed since this run started. Regenerate or reconcile before loading.';
        case 'level_missing': return 'The composite you were working in no longer exists. Reopen it and run Airbot again.';
        case 'invalid': return 'This result has validation errors and cannot be loaded.';
        case 'not_loadable': return 'This candidate is not loadable.';
        case 'not_committable': return 'This run cannot be loaded.';
        case 'not_found': return 'That result is no longer available.';
        case 'no_fix': return 'There is no fix to apply.';
        default: return message ?? 'Could not load this result.';
    }
}

// activity log

function timeLabel(ts, format) {
    return format ? format(ts) : new Date(ts).toLocaleTimeString();
}

const TYPE_LABELS = {
    run_started: () => 'Run started',
    turn_started: d => `Turn ${d.turn}`,
    model_response: d => d.toolCalls?.length ? `Model requested ${d.toolCalls.length} tool call(s)` : 'Model replied',
    tool_result: d => `${d.tool} ${d.ok ? 'applied' : 'rejected'}`,
    model_retry: d => `Retrying model call (attempt ${d.attempt})`,
    capability_refused: () => 'This model cannot run this effort',
    run_finished: d => `Finished: ${d.status} (${d.termination})`,
};

/**
    activity rows for display. doesnt includes thinking text, redaction already happened in activityLog
*/
export function activityEntries(entries, { limit = 200, formatTime = null } = {}) {
    return entries.slice(-limit).map(e => {
        const d = e.data ?? {};
        const label = TYPE_LABELS[e.type] ? TYPE_LABELS[e.type](d) : e.type;
        const detail = e.type === 'tool_result' && !d.ok ? d.reason ?? null : null;
        const text = e.type === 'model_response' && d.text ? String(d.text) : null;
        const tone = e.type === 'tool_result' && !d.ok ? 'warn'
            : e.type === 'run_finished' ? (d.status === 'completed' ? 'ok' : d.status === 'error' ? 'error' : 'warn')
            : 'idle';
        return { id: e.id, time: timeLabel(e.timestamp, formatTime), label, detail, text, tone, runId: e.runId };
    });
}

/** advise: the model's answer first, validator findings separately */
export function adviseView(advise) {
    if (!advise) return null;
    const findings = (advise.findings ?? []).map(f => (typeof f === 'string' ? f : (f.message ?? f.text ?? '')));
    return {
        answer: advise.summary ?? null,
        findings,
        graphUnchanged: advise.graphUnchanged !== false,
        status: advise.status,
    };
}

/** the panel's resize range (in px) */
export function clampPanelHeight(height, { min = 160, max = 520 } = {}) {
    return Math.min(max, Math.max(min, Math.round(height)));
}

/** one-to-one DOM id for a node's gradient definition (underscores are escaped too) */
export function gradientDefId(instanceId) {
    const escaped = String(instanceId).replace(/[^A-Za-z0-9-]|_/g, c => `_${c.charCodeAt(0).toString(16)}_`);
    return `airbot-grad-${escaped}`;
}

// autonomous limits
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

// explored alternatives for a finished autonomous run
export function alternativesModel(run) {
    if (!run?.alternatives?.length) return [];
    const rows = [];
    for (const fork of run.alternatives) {
        for (const b of fork.branches) {
            const isWinner = fork.winnerIndex === b.index;
            rows.push({
                forkIndex: fork.forkIndex,
                branchIndex: b.index,
                label: `Fork ${fork.forkIndex}, branch ${b.index}`,
                isWinner,
                valid: !!b.valid,
                scoreText: b.score == null ? 'Not scored' : `Score ${b.score}`,
                justification: b.justification ?? '',
                canLoad: run.status === 'completed' && !!b.valid && !!b.changed,
                loadReason: run.status !== 'completed' ? 'Only a finished run can load an alternative.'
                    : !b.valid ? 'This branch has validation errors.'
                    : !b.changed ? 'This branch made no change.' : null,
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

export const TERMINATIONS = Object.freeze({
    maxTurns: 'Turn limit reached', noProgress: 'No progress', budget: 'Budget used up', unresolved: 'Could not finish',
});

// the text shown on the collapsed pill, docked pill and floating pill
export function pillHeadline(v) {
    if (!v) return '';
    if (v.runStatus === 'stopped') return TERMINATIONS[v.termination] ?? 'Stopped';
    return statusPill(v).text;
}
