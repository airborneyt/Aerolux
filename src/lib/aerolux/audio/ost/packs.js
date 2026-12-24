// src/lib/aerolux/audio/ost/packs.js
//
// track and pack schema and registries
// there are both individual track/audio file registries and pack
// registries
//
//   import { defineTracks, definePack } from '$lib/aerolux/audio/ost/packs.js';
//
//   defineTracks([
//     { id: 'track_00', source: '/ost/00.mp3' },
//     { id: 'track_01', source: '/ost/01.mp3' },
//     // ... 24 total
//   ]);
//
//   definePack({
//     id: 'default',
//     name: 'Aerolux Default',
//     schedule: ['track_00', 'track_01', /* ...24 entries, index = hour */],
//   });

import { t } from '../../../../stores/locale.svelte.js';
import { createRegistry } from '../assets/registry.js';
import {
    BaseDirectory, exists, mkdir, remove, rename, stat, writeFile,
} from '@tauri-apps/plugin-fs';
import { appDataDir, join } from '@tauri-apps/api/path';
import { convertFileSrc } from '@tauri-apps/api/core';

const trackRegistry = createRegistry('ost-track');
const packRegistry = createRegistry('ost-pack');

const trackDefs = new Map();
const packDefs = new Map();

const CACHE_ROOT = 'ost';
const BASE = { baseDir: BaseDirectory.AppData };

/** @typedef {{ id: string, source: string }} OstTrackDef */

export function defineTrack(def) {
    if (!def?.id || !def?.source) {
        console.error('[audio] defineTrack requires { id, source }. Skipping...', def);
        return null;
    }
    trackDefs.set(def.id, { ...def });
    return trackRegistry.define(def.id, { ...def });
}

export function defineTracks(defs) {
    return defs.map(defineTrack);
}

export function getTrack(id) { return trackRegistry.get(id); }

/**
    @typedef {{
        id: string,
        name?: string,
        schedule: string[],
        remote?: { baseUrl: string, files?: Record<string, string> },
    }} OstPack
*/

/** @param {OstPack} pack  `schedule` must have exactly 24 entries, index = hour */
export function definePack(pack) {
    if (!pack?.id || !Array.isArray(pack.schedule) || pack.schedule.length !== 24) {
        console.error('[audio] definePack requires { id, schedule: [24 track ids] }. Skipping...', pack);
        return null;
    }
    if (pack.remote && (typeof pack.remote.baseUrl !== 'string' || !pack.remote.baseUrl.endsWith('/'))) {
        console.error('[audio] definePack remote.baseUrl must be a string ending in "/". Skipping...', pack);
        return null;
    }
    const def = { name: pack.id, ...pack };
    packDefs.set(def.id, def);
    return packRegistry.define(def.id, def);
}

export function getPack(id) { return packRegistry.get(id); }
export function listPacks() { return packRegistry.list(); }


function requiredTracks(pack) { return [...new Set(pack.schedule)]; }

function fileFor(pack, trackId) {
    return pack.remote?.files?.[trackId] ?? `${trackId}.mp3`;
}

function cachePath(pack, trackId) {
    return `${CACHE_ROOT}/${pack.id}/${fileFor(pack, trackId)}`;
}

function requirePack(id) {
    const pack = packDefs.get(id);
    if (!pack) throw new Error(t('errors.unknownSoundPack', { id }));
    return pack;
}

async function statusFor(pack) {
    if (!pack.remote) {
        return { bundled: true, downloadable: false, installed: true, partial: false, deletable: false, sizeBytes: null };
    }
    const tracks = requiredTracks(pack);
    let present = 0, bytes = 0;
    for (const t of tracks) {
        const p = cachePath(pack, t);
        if (await exists(p, BASE)) {
            present++;
            try { bytes += (await stat(p, BASE)).size ?? 0; } catch { }
        }
    }
    return {
        bundled: false,
        downloadable: true,
        installed: present === tracks.length,
        partial: present > 0 && present < tracks.length,
        deletable: present > 0,
        sizeBytes: present ? bytes : null,
    };
}

export async function listOstPacks() {
    const out = [];
    for (const pack of packDefs.values()) {
        out.push({ id: pack.id, name: pack.name ?? pack.id, ...(await statusFor(pack)) });
    }
    return out;
}

async function fetchWithProgress(url, onFraction) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Server returned HTTP ${res.status} for ${url}`);
    const total = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        if (total) onFraction(got / total);
    }
    const out = new Uint8Array(got);
    let offset = 0;
    for (const c of chunks) { out.set(c, offset); offset += c.length; }
    return out;
}

export async function downloadOstPack(id, onProgress = () => {}) {
    const pack = requirePack(id);
    if (!pack.remote) throw new Error(`"${pack.name ?? id}" is built into the app and can't be downloaded.`);

    const tracks = requiredTracks(pack);
    await mkdir(`${CACHE_ROOT}/${pack.id}`, { ...BASE, recursive: true });

    for (let i = 0; i < tracks.length; i++) {
        const trackId = tracks[i];
        const url = pack.remote.baseUrl + fileFor(pack, trackId);
        const bytes = await fetchWithProgress(url, frac =>
            onProgress(Math.round(((i + frac) / tracks.length) * 100)));
        const final = cachePath(pack, trackId);
        const part = `${final}.part`;
        await writeFile(part, bytes, BASE);
        await rename(part, final, { oldPathBaseDir: BaseDirectory.AppData, newPathBaseDir: BaseDirectory.AppData });
    }
    onProgress(100);
}

export async function deleteOstPack(id) {
    const pack = requirePack(id);
    if (!pack.remote) throw new Error(`"${pack.name ?? id}" is built into the app and can't be deleted.`);
    await remove(`${CACHE_ROOT}/${pack.id}`, { ...BASE, recursive: true });
}

export async function resolveTrackSource(packId, trackId) {
    const pack = packDefs.get(packId);
    if (pack?.remote && await exists(cachePath(pack, trackId), BASE)) {
        return convertFileSrc(await join(await appDataDir(), cachePath(pack, trackId)));
    }
    return trackDefs.get(trackId)?.source ?? null;
}