// src/lib/aerolux/airbot/toolCallLog.js
// append-only record of every tool call attempt
// activityLog reads this

let __idCounter = 0;
function makeId() { return `log_${++__idCounter}_${Date.now()}`; }

/** @returns {{record:Function, list:Function, clear:Function}} */
export function createToolCallLog() {
    let entries = [];

    function record(entry) {
        const full = { id: makeId(), timestamp: Date.now(), ...entry };
        entries.push(full);
        return full;
    }

    function list() { return [...entries]; }
    function clear() { entries = []; }

    return { record, list, clear };
}
