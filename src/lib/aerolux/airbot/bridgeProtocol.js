// src/lib/aerolux/airbot.bridgeProtocol.js
// messages between the window that owns the airbot run and a detached airbot window
// the run and all graph access stay in the owner (main). the detached window sends allow-listed
// commands and receives throttled snapshots. `bus` is { emit(name, payload), listen(name, fn) }

export const ALLOWED_COMMANDS = Object.freeze([
    'setMode', 'setOverride', 'setCollapsed', 'close', 'start', 'stop', 'note',
    'loadCandidate', 'dismissCandidate', 'applyCurrentFix', 'dismissFix',
    'loadRun', 'loadAlternative', 'dismissRun',
    'openDoc', 'closeDoc', 'executeAction', 'clearHistory', 'refreshRuntime',
]);

export const CHANNELS = Object.freeze({
    snapshot: 'airbot:snapshot', command: 'airbot:command', result: 'airbot:result', hello: 'airbot:hello',
});

export function toWire(value) {
    if (value instanceof Map) return { __map: [...value].map(([k, v]) => [toWire(k), toWire(v)]) };
    if (Array.isArray(value)) return value.map(v => (v === undefined || typeof v === 'function' ? null : toWire(v)));
    if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) if (v !== undefined && typeof v !== 'function') out[k] = toWire(v);
        return out;
    }
    return value === undefined || typeof value === 'function' ? null : value;
}

export function fromWire(value) {
    if (Array.isArray(value)) return value.map(fromWire);
    if (value && typeof value === 'object') {
        if (Array.isArray(value.__map)) return new Map(value.__map.map(([k, v]) => [fromWire(k), fromWire(v)]));
        const out = {};
        for (const [k, v] of Object.entries(value)) out[k] = fromWire(v);
        return out;
    }
    return value;
}

export function createHostBridge({ bus, controller, throttleMs = 80, setTimer = setTimeout, clearTimer = clearTimeout }) {
    let current = null;
    let pending = null;
    let timer = null;

    function flush() {
        timer = null;
        if (pending === null) return;
        current = pending;
        pending = null;
        bus.emit(CHANNELS.snapshot, toWire(current));
    }

    function pushSnapshot(snap) {
        pending = snap;
        if (timer === null) timer = setTimer(flush, throttleMs);
    }

    const offHello = bus.listen(CHANNELS.hello, () => {
        if (current) bus.emit(CHANNELS.snapshot, toWire(current));
    });

    const offCommand = bus.listen(CHANNELS.command, async message => {
        const { id, name } = message ?? {};
        if (!ALLOWED_COMMANDS.includes(name) || typeof controller[name] !== 'function') {
            bus.emit(CHANNELS.result, { id, ok: false, error: `Command not allowed: ${name}` });
            return;
        }
        try {
            const args = fromWire(message.args ?? []);
            const value = await controller[name](...args);
            bus.emit(CHANNELS.result, { id, ok: true, value: toWire(value) });
        } catch (err) {
            bus.emit(CHANNELS.result, { id, ok: false, error: err?.message ?? String(err) });
        }
    });

    return {
        pushSnapshot,
        flush,
        dispose() {
            if (timer !== null) clearTimer(timer);
            offHello?.();
            offCommand?.();
        },
    };
}

export function createRemoteController({ bus, onSnapshot = () => {} }) {
    let nextId = 1;
    let latest = null;
    const pending = new Map();

    bus.listen(CHANNELS.snapshot, wire => { latest = fromWire(wire); onSnapshot(latest); });
    bus.listen(CHANNELS.result, message => {
        const { id, ok, value, error } = message ?? {};
        const waiter = pending.get(id);
        if (!waiter) return;
        pending.delete(id);
        ok ? waiter.resolve(fromWire(value)) : waiter.reject(new Error(error));
    });

    const controller = {
        snapshot: () => latest,
        requestSnapshot: () => bus.emit(CHANNELS.hello, {}),
    };
    for (const name of ALLOWED_COMMANDS) {
        controller[name] = (...args) => new Promise((resolve, reject) => {
            const id = nextId++;
            pending.set(id, { resolve, reject });
            bus.emit(CHANNELS.command, { id, name, args: toWire(args) });
        });
    }
    return controller;
}
