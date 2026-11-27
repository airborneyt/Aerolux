// src/lib/aerolux/airbot/activitySignal.js
// reads the activity log and reports what the model is doing right now
// waiting: a model request is in progress
// impulses: replies and tool results, each one is a discrete moment the orb can react to

const IMPULSE_TYPES = new Set(['model_response', 'tool_result']);

export function activitySignal(entries = []) {
    let waiting = false;
    let impulseCount = 0;
    let lastImpulseAt = null;
    for (const e of entries) {
        if (e.type === 'turn_started' || e.type === 'model_retry') waiting = true;
        if (e.type === 'model_response' || e.type === 'run_finished') waiting = false;
        if (IMPULSE_TYPES.has(e.type)) {
            impulseCount++;
            lastImpulseAt = e.timestamp;
        }
    }
    return { waiting, impulseCount, lastImpulseAt };
}