// src/lib/aerolux/bridge/client.js
// this is where the connection lifecycle is handled
//
// rust-side surface:
//   commands: bridge_start(), bridge_stop(), bridge_send(json: string)
//   events:   'bridge:connected'    -> {}
//             'bridge:disconnected' -> { reason: string }
//             'bridge:message'      -> { json: string }  (one Aerolux Bridge message)

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { makeMessage, makeErrorMessage, validateMessage, MESSAGE_TYPES } from './protocol.js';

let unlistenFns = [];
let messageHandlers = new Set();
let statusHandlers = new Set();
const pendingReplies = new Map();

let connected = false;

function notifyStatus(status) {
    for (const fn of statusHandlers) {
        try { fn(status); } catch (error) { console.error(error); }
    }
}

// this starts the local bridge listener on the rust-end and wires up
// any event listeners
export async function startBridge() {
    if (unlistenFns.length) return;
    try {
        unlistenFns.push(await listen('bridge:connected', () => {
            if (!connected) {
                connected = true;
                notifyStatus({ connected: true });
            }
        }));

        unlistenFns.push(await listen('bridge:disconnected', (e) => {
            connected = false;
            rejectPendingReplies(new Error(e.payload?.reason ?? 'AeroFlux: bridge disconnected.'));
            notifyStatus({ connected: false, reason: e.payload?.reason ?? null });
        }));

        unlistenFns.push(await listen('bridge:message', (e) => {
            let raw;
            try { raw = JSON.parse(e.payload.json); } catch { return; }
            const result = validateMessage(raw);
            if (!result.ok) {
                send(makeErrorMessage(raw?.id ?? null, result.reason)).catch(() => {});
                return;
            }
            const replyTo = result.message.payload?.inReplyToId ?? result.message.payload?.requestId;
            if (replyTo && pendingReplies.has(replyTo)) {
                const pending = pendingReplies.get(replyTo);
                const isError = result.message.type === MESSAGE_TYPES.ERROR;
                if (isError || !pending.expectedTypes || pending.expectedTypes.has(result.message.type)) {
                    pendingReplies.delete(replyTo);
                    clearTimeout(pending.timer);
                    if (isError) pending.reject(new Error(result.message.payload.reason ?? 'Bridge error'));
                    else pending.resolve(result.message);
                }
            }
            for (const fn of messageHandlers) { try { fn(result.message); } catch (error) { console.error(error); } }
        }));

        const alreadyConnected = await invoke('bridge_start');
        if (alreadyConnected && !connected) {
            // The Rust listener auto-starts with the app, so the device may
            // already be connected and its initial hello may have been emitted
            // before these listeners were attached. Re-handshake to sync state.
            connected = true;
            notifyStatus({ connected: true });
            send(makeMessage(MESSAGE_TYPES.CONNECTION_HELLO, {
                peer: 'aerolux',
                protocolVersion: 1,
            })).catch(() => {});
        }
    } catch (error) {
        for (const unlisten of unlistenFns) unlisten();
        unlistenFns = [];
        connected = false;
        rejectPendingReplies(error);
        throw error;
    }
}

export async function stopBridge() {
    await invoke('bridge_stop').catch(() => {});
    rejectPendingReplies(new Error('AeroFlux: bridge stopped.'));
    for (const fn of unlistenFns) fn();
    unlistenFns = [];
    connected = false;
}

export function isConnected() {
    return connected;
}

// this sends an already-built message portal
export async function send(message) {
    if (!unlistenFns.length) throw new Error('AeroFlux: not started.');
    const result = validateMessage(message);
    if (!result.ok) throw new Error(`AeroFlux: refusing invalid outbound message: ${result.reason}`);
    await invoke('bridge_send', { json: JSON.stringify(message) });
}

// convenience function to build and send in one call
export async function sendType(type, payload = {}) {
    return send(makeMessage(type, payload));
}

// subscribe to every validated inbound message and return an unsubscribe function
export function onMessage(fn) {
    messageHandlers.add(fn);
    return () => messageHandlers.delete(fn);
}

// subscribe to connect/disconnect transitions and return an unsubscribe function
export function onStatusChange(fn) {
    statusHandlers.add(fn);
    return () => statusHandlers.delete(fn);
}

// wait for a reply to a specific outbound message id (matched by the 
// m4l end echoing it back like clip.created replying to clip.create)
// not every message has a reply; callers that dont need one should
// just use send()/sendType() directly
export function waitForReply(requestId, { timeoutMs = 15000, expectedTypes = null } = {}) {
    if (pendingReplies.has(requestId)) return Promise.reject(new Error(`AeroFlux: request "${requestId}" is already awaiting a reply.`));
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            pendingReplies.delete(requestId);
            reject(new Error('AeroFlux: reply timed out.'));
        }, timeoutMs);
        pendingReplies.set(requestId, { resolve, reject, timer, expectedTypes: expectedTypes ? new Set(expectedTypes) : null });
    });
}

export function cancelReply(requestId, error = new Error('AeroFlux: request could not be sent.')) {
    const pending = pendingReplies.get(requestId);
    if (!pending) return false;
    clearTimeout(pending.timer);
    pendingReplies.delete(requestId);
    pending.reject(error);
    return true;
}

function rejectPendingReplies(error) {
    for (const [requestId, pending] of pendingReplies) {
        clearTimeout(pending.timer);
        pending.reject(error);
        pendingReplies.delete(requestId);
    }
}
