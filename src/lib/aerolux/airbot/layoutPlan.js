// src/lib/aerolux/airbot/layoutPlan.js
// layout rules for the docked panel. results share of the width, from 0 to 1

export const SPLIT = Object.freeze({ min: 0.25, max: 0.75, whileRunning: 0.3, afterRun: 0.65 });

// true once the current mode has something to show in the results area
export function hasResultFor(v) {
    if (!v) return false;
    if (v.mode === 'ideate') return (v.candidates?.length ?? 0) > 0;
    if (v.mode === 'fix') return !!v.fix;
    if (v.mode === 'autonomous') return !!v.autonomous;
    if (v.mode === 'advise') return !!v.advise;
    return false;
}

// while generating, the activity log has priority. after the run, results do
export function splitRatioFor(v) {
    return v?.running ? SPLIT.whileRunning : SPLIT.afterRun;
}

export function clampSplit(r) {
    if (!Number.isFinite(r)) return SPLIT.afterRun;
    return Math.min(SPLIT.max, Math.max(SPLIT.min, r));
}

// the activity log collapses when a finished run has a result. the user can reopen it
export function activityCollapsedFor(v, userReopened = false) {
    return !!v && !v.running && hasResultFor(v) && !userReopened;
}
