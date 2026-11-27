// src/lib/aerolux/airbot/airbotOrbStatus.js
// synchronisation helper for the different orb dock positions

export function awaitingDecision(v) {
    if (!v || v.running) return false;
    if (v.mode === 'fix') return !!v.fix;
    if (v.mode === 'autonomous') return !!v.autonomous;
    return false;
}

export function orbStatusFor(v, { ready = false } = {}) {
    if (!v || !ready) return 'offline';
    if (v.error || v.runStatus === 'error') return 'error';
    if (v.running) return 'working';
    if (v.runStatus === 'cancelled' || v.runStatus === 'stopped') return 'stopped';
    if (awaitingDecision(v)) return 'needsYou';
    return 'idle';
}
