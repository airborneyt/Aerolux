// src/stores/bridge.svelte.js
// this is a reactive wrapper around lib/bridge/client.js
// it owns connection status that BridgePanel.svelte reads

import * as bridgeClient from '../lib/aerolux/bridge/client.js';
import { MESSAGE_TYPES } from '../lib/aerolux/bridge/protocol.js';
import * as preview from '../lib/aerolux/bridge/preview.js';
import { importClip } from '../lib/aerolux/bridge/clips.js';
import { clearAll, registerInstance, unregisterClip } from '../lib/aerolux/bridge/session.js';
import { kinetic } from './kinetic.svelte.js';

let transportHandler = null;
export function setTransportHandler(fn) {
    transportHandler = fn;
    if (fn && bridge.connected) fn(bridge.transport);
}
let clipImportHandler = null;
const pendingClipImports = [];
export function setClipImportHandler(fn) {
    clipImportHandler = fn;
    if (fn) while (pendingClipImports.length) receiveClipImport(pendingClipImports.shift());
}
let clipChangeHandler = null;
export function setClipChangeHandler(fn) { clipChangeHandler = fn; }
let previewHandler = null;
export function setPreviewHandler(fn) {
    previewHandler = fn;
    if (fn && bridge.preview.active) fn({ effectId: bridge.preview.effectId, localBeat: bridge.preview.localBeat });
}

export const bridge = $state({
    connected: false,
    lastError: null,
    transport: { bpm: 120, beat: 0, playing: false, loop: { enabled: false, start: 0, length: 0 } },
    preview: { active: false, effectId: null, localBeat: 0 },
    session: null,
    links: [],
});

let started = false;
let subscriptionsInstalled = false;
let removeMessageListener = null;
let removeStatusListener = null;

export async function connectBridge() {
    if (started) return;
    started = true;

    if (!subscriptionsInstalled) {
        removeStatusListener = bridgeClient.onStatusChange(({ connected, reason }) => {
            bridge.connected = connected;
            if (connected) bridge.lastError = null;
            else clearBridgePreview(reason);
        });

        removeMessageListener = bridgeClient.onMessage((msg) => {
            if (msg.type === MESSAGE_TYPES.CONNECTION_HELLO) {
                bridgeClient.sendType(MESSAGE_TYPES.CONNECTION_ACK, { peer: 'aerolux', protocolVersion: 1, inReplyToId: msg.id }).catch(() => {});
            } else if (msg.type === MESSAGE_TYPES.CONNECTION_PING) {
                bridgeClient.sendType(MESSAGE_TYPES.CONNECTION_PONG, { inReplyToId: msg.id, sentAt: msg.payload?.sentAt }).catch(() => {});
            } else if (msg.type === MESSAGE_TYPES.TRANSPORT_STATE) {
                Object.assign(bridge.transport, msg.payload);
                applyIncomingTransportState(msg.payload);
            } else if (msg.type === MESSAGE_TYPES.TRANSPORT_POSITION) {
                bridge.transport.beat = Number(msg.payload.beat) || 0;
                applyIncomingTransportState({ beat: bridge.transport.beat });
                const result = preview.onPreviewPosition(bridge.transport.beat, msg.payload.effectID);
                if (result) {
                    bridge.preview = { active: true, effectId: result.effectId, localBeat: result.localBeat };
                    previewHandler?.(result);
                }
            } else if (msg.type === MESSAGE_TYPES.PREVIEW_POSITION) {
                const absoluteBeat = Number(msg.payload.absoluteBeat);
                if (!Number.isFinite(absoluteBeat)) return;
                const result = preview.onPreviewPosition(absoluteBeat, msg.payload.effectID);
                if (result) {
                    bridge.preview = { active: true, effectId: result.effectId, localBeat: result.localBeat };
                    previewHandler?.(result);
                }
            } else if (msg.type === MESSAGE_TYPES.PREVIEW_BEGIN) {
                const result = preview.beginPreview(msg.payload.effectID, Number(msg.payload.absoluteBeat) || 0, Number(msg.payload.effectStartBeat) || 0);
                bridge.preview = result ? { active: true, effectId: result.effectId, localBeat: result.localBeat } : bridge.preview;
                if (result) previewHandler?.(result);
            } else if (msg.type === MESSAGE_TYPES.PREVIEW_END) {
                preview.endPreview();
                bridge.preview = { active: false, effectId: null, localBeat: 0 };
                previewHandler?.(null);
            } else if (msg.type === MESSAGE_TYPES.CLIP_IMPORT) {
                if (clipImportHandler) receiveClipImport(msg);
                else pendingClipImports.push(msg);
            } else if (msg.type === MESSAGE_TYPES.CLIP_CHANGED) {
                const link = bridge.links.find(item => item.clipId === msg.payload.clipId);
                if (link) link.status = 'modified_in_live';
                clipChangeHandler?.(msg.payload);
            } else if (msg.type === MESSAGE_TYPES.CLIP_MISSING) {
                const link = bridge.links.find(item => item.clipId === msg.payload.clipId);
                if (link) link.status = 'missing';
                unregisterClip(msg.payload.clipId);
                clipChangeHandler?.({ ...msg.payload, missing: true });
            } else if (msg.type === MESSAGE_TYPES.CLIP_DELETED) {
                bridge.links = bridge.links.filter(link => link.clipId !== msg.payload.clipId);
                unregisterClip(msg.payload.clipId);
            } else if (msg.type === MESSAGE_TYPES.CLIP_UNLINKED) {
                const link = bridge.links.find(item => item.clipId === msg.payload.clipId);
                if (link) { link.effectId = null; link.status = 'unlinked'; }
                unregisterClip(msg.payload.clipId);
            } else if (msg.type === MESSAGE_TYPES.SESSION_STATE) {
                bridge.session = msg.payload.session ?? msg.payload;
                bridge.links = Object.entries(bridge.session?.clips ?? {}).map(([clipId, clip]) => ({ clipId, ...clip }));
                clearAll();
                for (const link of bridge.links) {
                    if (link.effectId && link.liveId && link.status !== 'missing') registerInstance(link.effectId, link.clipId);
                }
            } else if (msg.type === MESSAGE_TYPES.ERROR) {
                bridge.lastError = msg.payload?.reason ?? 'Unknown bridge error';
            }
        });
        subscriptionsInstalled = true;
    }

    try {
        await bridgeClient.startBridge();
    } catch (error) {
        started = false;
        bridge.lastError = error.message;
        throw error;
    }
}

function receiveClipImport(msg) {
    try {
        const clipData = importClip(msg, kinetic.transport.timeDiv);
        const instanceId = clipImportHandler?.({ clipId: msg.payload.clipId, trackId: msg.payload.trackId, clipData, midi: msg.payload.midi });
        if (instanceId) {
            registerInstance(instanceId, msg.payload.clipId);
            bridgeClient.sendType(MESSAGE_TYPES.CLIP_LINKED, {
                clipId: msg.payload.clipId,
                effectId: instanceId,
                inReplyToId: msg.payload.inReplyToId ?? undefined,
            }).catch(() => {});
        } else if (msg.payload.inReplyToId) {
            bridgeClient.sendType(MESSAGE_TYPES.ERROR, {
                inReplyToId: msg.payload.inReplyToId,
                reason: 'Aerolux could not create an effect from the selected MIDI clip.',
            }).catch(() => {});
        }
    } catch (error) {
        bridge.lastError = error.message;
        if (msg.payload?.inReplyToId) {
            bridgeClient.sendType(MESSAGE_TYPES.ERROR, { inReplyToId: msg.payload.inReplyToId, reason: error.message }).catch(() => {});
        }
    }
}

function applyIncomingTransportState(payload) {
    transportHandler?.(payload);
}

function clearBridgePreview(reason = null) {
    preview.endPreview();
    bridge.preview = { active: false, effectId: null, localBeat: 0 };
    previewHandler?.(null);
    if (reason) bridge.lastError = reason;
}

export async function disconnectBridge() {
    await bridgeClient.stopBridge();
    started = false;
    bridge.connected = false;
    clearBridgePreview();
}

export function getBridgeClient() { return bridgeClient; }

export function sendTransportUpdate(transport) {
    if (!bridge.connected || !transport) return Promise.resolve(false);
    return bridgeClient.sendType(MESSAGE_TYPES.TRANSPORT_SET, {
        bpm: transport.bpm,
        beat: transport.playheadTick / transport.timeDiv,
        playing: transport.playing,
        loop: { enabled: transport.loop },
    });
}
