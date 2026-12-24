// src/lib/aerolux/vlpScheduler.js

import { invoke } from '@tauri-apps/api/core';

const pending = new Map();
let flushScheduled = false;
let flushInFlight = false;

export function scheduleVlpFrame(entry) {
    pending.set(entry.id, entry);
    if (!flushScheduled && !flushInFlight) {
        flushScheduled = true;
        queueMicrotask(flush);
    }
}

export function cancelVlpFrame(id) {
    pending.delete(id);
}

export function disposeVlpInstance(id) {
    return invoke('vlp_dispose', { instanceId: id }).catch(() => {});
}

function decodeBytes(result) {
    if (result instanceof ArrayBuffer) return new Uint8Array(result);
    if (ArrayBuffer.isView(result)) return new Uint8Array(result.buffer, result.byteOffset, result.byteLength);
    if (Array.isArray(result)) return Uint8Array.from(result);
    return null;
}

async function flush() {
    flushScheduled = false;
    if (flushInFlight || !pending.size) return;
    flushInFlight = true;

    const batch = [...pending.values()];
    pending.clear();
    const frames = [];
    const metas = [];
    for (const entry of batch) {
        let frame = null;
        try {
            frame = entry.collect();
        } catch (e) {
            entry.fail(e);
            continue;
        }
        if (!frame) continue;
        frames.push(frame);
        metas.push({ entry, width: frame.width, height: frame.height, len: frame.width * frame.height * 4 });
    }

    const applied = new Set(); // settled metas: successfully applied or already failed by the per-entry catch
    try {
        if (!frames.length) return;
        const result = await invoke('vlp_render_frames', { frames });
        const bytes = decodeBytes(result);
        const total = metas.reduce((a, m) => a + m.len, 0);
        if (!bytes || bytes.length !== total) {
            throw new Error('VirtualLP: unexpected wgpu batch payload');
        }
        let off = 0;
        for (const m of metas) {
            const slice = bytes.subarray(off, off + m.len);
            off += m.len;
            try {
                m.entry.apply(slice, m.width, m.height);
            } catch (e) {
                m.entry.fail(e);
            } finally {
                applied.add(m);
            }
        }
    } catch (e) {
        for (const m of metas) if (!applied.has(m)) m.entry.fail(e);
    } finally {
        flushInFlight = false;
        if (pending.size) void flush();
    }
}
