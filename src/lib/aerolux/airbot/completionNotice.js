// src/lib/aerolux/airbot/completionNotice.js
// decides what, if anything, to tell the user when an Airbot run ends

export function completionNotice({ mode, runStatus, termination = null, error = null, candidates = 0, fix = null } = {}) {
    if (runStatus === 'cancelled') return null;
    if (error || runStatus === 'error') {
        return { kind: 'error', title: 'Airbot could not finish', body: error ?? 'The run stopped with an error.' };
    }
    if (runStatus === 'stopped' || termination === 'unresolved') {
        return { kind: 'error', title: 'Airbot could not finish', body: 'The run stopped before it reached a result.' };
    }
    if (runStatus !== 'completed') return null;

    if (mode === 'ideate' && candidates > 0) {
        return { kind: 'needs_input', title: 'Candidates ready', body: `${candidates} candidates are ready. Choose one to load.` };
    }
    if (mode === 'fix' && fix) {
        return { kind: 'needs_input', title: 'Fix ready', body: 'A repair is ready. Review the diff and apply it.' };
    }
    if (mode === 'autonomous') {
        return { kind: 'needs_input', title: 'Autonomous finished', body: 'Load the result or an explored alternative.' };
    }
    return { kind: 'success', title: 'Airbot finished', body: 'Your request is complete.' };
}
