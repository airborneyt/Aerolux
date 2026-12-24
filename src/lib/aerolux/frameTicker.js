// src/lib/aerolux/frameTicker.js
const listeners = new Set();
let rafId = null;

function tick(now) {
    rafId = requestAnimationFrame(tick);
    // a hidden window (closed to the tray) must not keep rendering
    if (document.hidden) return;
    for (const fn of listeners) fn(now);
}

// loop stops when the last subscriber unsubscribes: idle pages burn zero rAF callbacks
export function subscribeFrame(fn) {
    listeners.add(fn);
    if (rafId === null) rafId = requestAnimationFrame(tick);
    return () => unsubscribeFrame(fn);
}

export function unsubscribeFrame(fn) {
    listeners.delete(fn);
    if (!listeners.size && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
}

/** exposed for tests only, not part of the public API */
export function _subscriberCount() { return listeners.size; }