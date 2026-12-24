// live-side.js [v8 live-side.js 2 2]
// AeroFlux LiveAPI Half
//
// this file manages everything that needs liveapi. bridge-net.js communicates
// with this file if it wants to create/send anything

inlets = 2;
outlets = 2;
autowatch = 1;

// local protocol constants –––––––––––––––––––––––––––––––––––––––––
// mirrors bridge-protocol.js's MESSAGE_TYPES
// change all three places together
const MESSAGE_TYPES = {
    TRANSPORT_STATE: 'transport.state',
    TRANSPORT_POSITION: 'transport.position',
    TRANSPORT_SET: 'transport.set',
    CONNECTION_HELLO: 'connection.hello',
    CONNECTION_ACK: 'connection.ack',
    CONNECTION_PING: 'connection.ping',
    CONNECTION_PONG: 'connection.pong',

    CLIP_CREATE: 'clip.create',
    CLIP_CREATED: 'clip.created',
    CLIP_UPDATE: 'clip.update',
    CLIP_UPDATED: 'clip.updated',
    CLIP_DELETE: 'clip.delete',
    CLIP_DELETED: 'clip.deleted',
    CLIP_LINK: 'clip.link',
    CLIP_LINKED: 'clip.linked',
    CLIP_UNLINK: 'clip.unlink',
    CLIP_UNLINKED: 'clip.unlinked',
    CLIP_IMPORT: 'clip.import',
    CLIP_CHANGED: 'clip.changed',
    CLIP_MISSING: 'clip.missing',

    PREVIEW_BEGIN: 'preview.begin',
    PREVIEW_POSITION: 'preview.position',
    PREVIEW_END: 'preview.end',

    ERROR: 'error',
    BRIDGE_CONNECTED: 'bridge.connected',
    BRIDGE_DISCONNECTED: 'bridge.disconnected',
    BRIDGE_ERROR: 'bridge.error',
    SESSION_REQUEST: 'session.request',
    SESSION_STATE: 'session.state',
};

const PROTOCOL_VERSION = 1;
const MAX_ATOM_JSON_CHARS = 8000;
const MAX_CHUNK_PARTS = 4096;
const MAX_INBOUND_CHUNK_SETS = 16;
const CHUNK_SET_TIMEOUT_MS = 30000;
const inboundJsonChunks = {};
const pendingClipCreateTasks = [];
const pendingNoteDicts = [];

function makeId() {
    if (typeof Math !== 'undefined') {
        return 'm4l_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
    }
}

function makeMessage(type, payload) {
    return {
        protocol: 'aerolux-bridge',
        version: PROTOCOL_VERSION,
        id: makeId(),
        type: type,
        payload: payload || {},
    };
}

const VALID_TYPES = {};
for (const key in MESSAGE_TYPES) VALID_TYPES[MESSAGE_TYPES[key]] = true;

function validateMessage(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { ok: false, reason: 'Message is not an object.' };
    }
    if (raw.protocol !== 'aerolux-bridge') {
        return { ok: false, reason: 'Unexpected protocol "' + raw.protocol + '".' };
    }
    if (typeof raw.version !== 'number') {
        return { ok: false, reason: 'Missing/invalid version.' };
    }
    if (raw.version !== PROTOCOL_VERSION) {
        return { ok: false, reason: 'Protocol version mismatch: got ' + raw.version + ', expected ' + PROTOCOL_VERSION + '.' };
    }
    if (typeof raw.id !== 'string' || !raw.id) {
        return { ok: false, reason: 'Missing message id.' };
    }
    if (!VALID_TYPES[raw.type]) {
        return { ok: false, reason: 'Unknown message type "' + raw.type + '".' };
    }
    if (raw.payload !== undefined && (!raw.payload || typeof raw.payload !== 'object' || Array.isArray(raw.payload))) {
        return { ok: false, reason: 'payload must be an object.' };
    }
    return { ok: true, message: raw };
}

let bridgeConnected = false;

// session tracker ––––––––––––––––––––––––––––––––––––––––––––––––––
// Live object IDs are the primary identity; the track/name/beat fields are a
// recovery breadcrumb for old sets or invalidated IDs.
let session = {
    schemaVersion: 1,
    project: { aeroluxSessionID: 'session-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8), createdAt: new Date().toISOString(), lastProtocolVersion: 1 },
    settings: { trackMode: 'automatic', transportSync: true, transportFromLive: true, transportToLive: true, previewFollow: true },
    tracks: {}, clips: {}, effects: {},
};

function mintClipKey() {
    return 'clip-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function serializeSession() {
    // Preserve Live IDs; breadcrumb fields permit migration recovery.
    const out = { schemaVersion: 1, project: session.project, settings: session.settings, tracks: session.tracks, clips: {}, effects: session.effects };
    for (const key in session.clips) {
        const entry = session.clips[key];
        out.clips[key] = {
            trackScriptingName: entry.trackScriptingName,
            trackLiveId: entry.trackLiveId || null,
            liveId: entry.liveId || null,
            startBeat: entry.startBeat,
            lengthBeats: entry.lengthBeats || 0,
            effectId: entry.effectId || null,
            sourceHash: entry.sourceHash || null,
            status: entry.status || 'linked',
        };
    }
    return JSON.stringify(out);
}

function deserializeSession(jsonString) {
    if (typeof jsonString !== 'string' || !jsonString) {
        session = { schemaVersion: 1, project: session.project, settings: session.settings, tracks: {}, clips: {}, effects: {} };
        return;
    }
    let parsed;
    try {
        parsed = JSON.parse(jsonString);
    } catch (err) {
        post('AeroFlux: session pattr data was unreadable, starting fresh.\n');
        session = { schemaVersion: 1, project: session.project, settings: session.settings, tracks: {}, clips: {}, effects: {} };
        return;
    }

    if (!parsed || typeof parsed !== 'object' || !parsed.clips || typeof parsed.clips !== 'object' ) {
        post('AeroFlux: restored session had no valid clips registry; starting empty.\n');
        session = { schemaVersion: 1, project: session.project, settings: session.settings, tracks: {}, clips: {}, effects: {} };
        return;
    }

    session = {
        schemaVersion: 1,
        project: parsed.project || session.project,
        settings: Object.assign({}, session.settings, parsed.settings || {}),
        tracks: parsed.tracks || {}, clips: {}, effects: parsed.effects || {},
    };
    if (typeof session.settings.transportSync !== 'boolean') session.settings.transportSync = true;
    if (typeof session.settings.transportFromLive !== 'boolean') session.settings.transportFromLive = true;
    if (typeof session.settings.transportToLive !== 'boolean') session.settings.transportToLive = true;
    if (typeof session.settings.previewFollow !== 'boolean') session.settings.previewFollow = true;

    for (const key in parsed.clips) {
        const entry = parsed.clips[key];
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        if (
            typeof entry.trackScriptingName !== 'string' ||
            !Number.isFinite(Number(entry.startBeat))
        ) {
            post('AeroFlux: skipping invalid persisted clip "' + key + '".\n');
            continue;
        }
        session.clips[key] = {
            trackScriptingName: entry.trackScriptingName,
            trackLiveId: Number(entry.trackLiveId) || null,
            startBeat: Number(entry.startBeat),
            lengthBeats: Number(entry.lengthBeats) || 0,
            effectId: entry.effectId || null,
            sourceHash: entry.sourceHash || null,
            status: entry.status || 'linked',
            liveId: Number(entry.liveId) || null,
            allowRecovery: !Number(entry.liveId),
        };
    }
    resolveAllClipsAgainstArrangement();
}

/**
 * refinds every store clipkey's liveapi object after reloading
 * done by walking each referenced track's arrangement_clips and matching
 * on the stored breadcrumb
 * 
 * any clipkey whose tracl/clip cannot be found is left without a liveid
 */
function resolveAllClipsAgainstArrangement() {
    let migrated = false;
    for (const key in session.clips) {
        const entry = session.clips[key];
        if (!entry) { continue; }
        if (entry.liveId && !new LiveAPI('id ' + entry.liveId).valid) entry.liveId = null;
        if (!entry.liveId && entry.allowRecovery) {
            entry.liveId = findClipByBreadcrumb(entry.trackLiveId, entry.trackScriptingName, entry.startBeat, entry.lengthBeats);
            entry.allowRecovery = false;
        }
        if (entry.liveId === null) {
            post('AeroFlux: persisted clip "' + key + '" could not be resolved in Arrangement.\n');
        } else {
            const clip = new LiveAPI('id ' + entry.liveId);
            try {
                const actualStart = Number(clip.get('start_time'));
                const actualLength = Number(clip.get('length'));
                if (Number.isFinite(actualStart) && actualStart !== entry.startBeat) { entry.startBeat = actualStart; migrated = true; }
                if (Number.isFinite(actualLength) && actualLength > 0 && actualLength !== entry.lengthBeats) { entry.lengthBeats = actualLength; migrated = true; }
            } catch (err) { post('AeroFlux: could not refresh timing for linked clip "' + key + '": ' + err + '\n'); }
            if (!entry.trackLiveId) {
                entry.trackLiveId = resolveContainingTrackId(clip);
                if (entry.trackLiveId) migrated = true;
            }
            watchClipNotes(key, entry);
            watchTrackClips(entry.trackLiveId);
        }
    }
    if (migrated) persistSession();
}

function watchClipNotes(clipId, entry) {
    if (!clipId || !entry || !entry.liveId || clipNoteObservers[clipId]) return;
    const observer = new LiveAPI(guardedCallback('clip notes', function () { onClipNotesChanged(clipId); }), 'id ' + entry.liveId);
    if (!observer.valid) return;
    observer.property = 'notes';
    clipNoteObservers[clipId] = observer;
}

function unwatchClipNotes(clipId) {
    const observer = clipNoteObservers[clipId];
    if (observer) { observer.property = ''; delete clipNoteObservers[clipId]; }
}

function onClipNotesChanged(clipId) {
    const entry = session.clips[clipId];
    if (!entry || !entry.liveId) return;
    const clip = new LiveAPI('id ' + entry.liveId);
    if (!clip.valid) return;
    let currentHash;
    try { currentHash = hashMidi(readNotesFromClip(clip)); }
    catch (err) { post('AeroFlux: failed to inspect linked clip ' + clipId + ': ' + err + '\n'); return; }
    if (currentHash === entry.sourceHash) {
        if (entry.status === 'modified_in_live') {
            entry.status = 'linked';
            if (entry.effectId && session.effects[entry.effectId]) session.effects[entry.effectId].state = 'linked';
            persistSession();
        }
        return;
    }
    if (entry.status !== 'modified_in_live') {
        entry.status = 'modified_in_live';
        if (entry.effectId && session.effects[entry.effectId]) session.effects[entry.effectId].state = 'modified_in_live';
        persistSession();
        if (entry.effectId) sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_CHANGED, { clipId, effectId: entry.effectId, sourceHash: entry.sourceHash, currentHash }));
    }
}

function watchTrackClips(trackId) {
    if (!trackId || trackClipObservers[trackId]) return;
    const callback = guardedCallback('track clips', function () { onTrackClipsChanged(trackId); });
    const observer = new LiveAPI(callback, 'id ' + trackId);
    if (!observer.valid) return;
    observer.property = 'arrangement_clips';
    const slotObserver = new LiveAPI(callback, 'id ' + trackId);
    if (slotObserver.valid) slotObserver.property = 'clip_slots';
    trackClipObservers[trackId] = [observer, slotObserver.valid ? slotObserver : null];
}

function onTrackClipsChanged(trackId) {
    let changed = false;
    for (const clipId in session.clips) {
        const entry = session.clips[clipId];
        if (!entry || entry.trackLiveId !== trackId || !entry.liveId) continue;
        let clip;
        try { clip = new LiveAPI('id ' + entry.liveId); } catch (err) { clip = null; }
        if (!clip || !clip.valid) {
            unwatchClipNotes(clipId);
            entry.liveId = null;
            entry.status = 'missing';
            if (entry.effectId && session.effects[entry.effectId]) session.effects[entry.effectId].state = 'missing';
            changed = true;
            if (entry.effectId) sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_MISSING, { clipId, effectId: entry.effectId }));
            continue;
        }
        const actualTrackId = resolveContainingTrackId(clip);
        if (!actualTrackId) {
            unwatchClipNotes(clipId);
            entry.liveId = null;
            entry.status = 'missing';
            if (entry.effectId && session.effects[entry.effectId]) session.effects[entry.effectId].state = 'missing';
            changed = true;
            if (entry.effectId) sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_MISSING, { clipId, effectId: entry.effectId }));
            continue;
        }
        if (actualTrackId !== entry.trackLiveId) {
            entry.trackLiveId = actualTrackId;
            entry.trackScriptingName = resolveContainingTrackName(clip);
            watchTrackClips(actualTrackId);
            changed = true;
        }
        const startBeat = Number(clip.get('start_time'));
        const lengthBeats = Number(clip.get('length'));
        if (startBeat !== entry.startBeat || lengthBeats !== entry.lengthBeats) {
            entry.startBeat = startBeat;
            entry.lengthBeats = lengthBeats;
            changed = true;
        }
    }
    if (changed) persistSession();
}

function onSongTracksChanged() {
    const tracked = {};
    for (const clipId in session.clips) {
        const entry = session.clips[clipId];
        if (entry && entry.trackLiveId) tracked[entry.trackLiveId] = true;
    }
    for (const trackId in tracked) onTrackClipsChanged(Number(trackId));
}

function watchSongTracks() {
    if (songTracksObserver) return;
    songTracksObserver = new LiveAPI(guardedCallback('song tracks', onSongTracksChanged), 'live_set');
    songTracksObserver.property = 'tracks';
}

function findClipByBreadcrumb(trackLiveId, trackScriptingName, startBeat, lengthBeats) {
    const liveSet = new LiveAPI('live_set');
    const trackCount = liveSet.getcount('tracks');

    for (let i = 0; i < trackCount; i++) {
        const track = new LiveAPI('live_set tracks ' + i);
        let trackName;
        try {
            trackName = track.get('name').toString();
        } catch (err) {
            post('AeroFlux: could not read track ' + i + ' name.\n');
            continue;
        }

        const trackMatches = trackLiveId ? track.id === trackLiveId : trackName === trackScriptingName;
        if (!trackMatches) continue;

        let clipCount;
        try {
            clipCount = track.getcount('arrangement_clips');
        } catch (err) {
            post('AeroFlux: could not read arrangement_clips for track "' + trackName + '".\n');
            return null;
        }

        for (let c = 0; c < clipCount; c++) {
            const clip = new LiveAPI('live_set tracks ' + i + ' arrangement_clips ' + c);
            if (!clip.valid) { continue; }
            const clipStart = Number(clip.get('start_time'));
            if (
                Number.isFinite(clipStart) &&
                Math.abs(clipStart - startBeat) < 0.001 && (!lengthBeats || Math.abs(Number(clip.get('length')) - lengthBeats) < 0.001)
            ) { return clip.id; }
        }
    }
    return null;
}

// transport ––––––––––––––––––––––––––––––––––––––––––––––––––––––––

let transportState = { bpm: 120, beat: 0, playing: false, loop: { enabled: false, start: 0, length: 0 }, timeSignature: { numerator: 4, denominator: 4 } };
let previewEffectId = null;
let previewEffectStartBeat = 0;
let lastTransportStateBeat = null;
let songTimeObserver = null;
let songTimeTask = null;
let tempoObserver = null;
let playingObserver = null;
let loopStartObserver = null;
let loopLengthObserver = null;
let loopEnabledObserver = null;
let signatureNumeratorObserver = null;
let signatureDenominatorObserver = null;
const clipNoteObservers = {};
const trackClipObservers = {};
let songTracksObserver = null;

function guardedCallback(label, fn) {
    return function () {
        try { fn(); }
        catch (err) { post('AeroFlux: ' + label + ' callback failed: ' + err + '\n'); }
    };
}

function initTransportObserver() {
    songTimeObserver = new LiveAPI(guardedCallback('song position', onSongTimeChanged), 'live_set');
    songTimeObserver.property = 'current_song_time';

    tempoObserver = new LiveAPI(guardedCallback('tempo', onTempoChanged), 'live_set');
    tempoObserver.property = 'tempo';

    playingObserver = new LiveAPI(guardedCallback('play state', onPlayingChanged), 'live_set');
    playingObserver.property = 'is_playing';
    loopStartObserver = new LiveAPI(guardedCallback('loop start', onLoopChanged), 'live_set'); loopStartObserver.property = 'loop_start';
    loopLengthObserver = new LiveAPI(guardedCallback('loop length', onLoopChanged), 'live_set'); loopLengthObserver.property = 'loop_length';
    loopEnabledObserver = new LiveAPI(guardedCallback('loop enabled', onLoopChanged), 'live_set'); loopEnabledObserver.property = 'loop';
    signatureNumeratorObserver = new LiveAPI(guardedCallback('time signature', onLoopChanged), 'live_set'); signatureNumeratorObserver.property = 'signature_numerator';
    signatureDenominatorObserver = new LiveAPI(guardedCallback('time signature', onLoopChanged), 'live_set'); signatureDenominatorObserver.property = 'signature_denominator';
    publishTransportState();
}

function publishTransportState() {
    const s = new LiveAPI('live_set');
    transportState.bpm = Number(s.get('tempo')) || 120;
    transportState.beat = Number(s.get('current_song_time')) || 0;
    transportState.playing = !!Number(s.get('is_playing'));
    transportState.loop = { enabled: !!Number(s.get('loop')), start: Number(s.get('loop_start')) || 0, length: Number(s.get('loop_length')) || 0 };
    transportState.timeSignature = { numerator: Number(s.get('signature_numerator')) || 4, denominator: Number(s.get('signature_denominator')) || 4 };
    lastTransportStateBeat = transportState.beat;
    updateArrangementPreview(transportState.beat);
    if (!session.settings.transportSync || !session.settings.transportFromLive) return;
    sendToAerolux(makeMessage(MESSAGE_TYPES.TRANSPORT_STATE, transportState));
}
function onLoopChanged() { publishTransportState(); }

function onSongTimeChanged() {
    // Coalesce Live's frequent playhead notifications. One LiveAPI scan and
    // one UI/WebSocket event every 33 ms is enough for smooth preview follow.
    if (songTimeTask) return;
    songTimeTask = new Task(function () {
        const task = songTimeTask;
        songTimeTask = null;
        try {
            const liveSet = new LiveAPI('live_set');
            transportState.beat = Number(liveSet.get('current_song_time'));
            transportState.playing = !!Number(liveSet.get('is_playing'));
            updateArrangementPreview(transportState.beat);
            if (session.settings.transportSync && session.settings.transportFromLive && !transportState.playing && transportState.beat !== lastTransportStateBeat) {
                lastTransportStateBeat = transportState.beat;
                sendToAerolux(makeMessage(MESSAGE_TYPES.TRANSPORT_STATE, transportState));
            }
            if (session.settings.previewFollow && previewEffectId) {
                sendToAerolux(makeMessage(MESSAGE_TYPES.PREVIEW_POSITION, {
                    effectID: previewEffectId,
                    absoluteBeat: transportState.beat,
                    effectStartBeat: previewEffectStartBeat,
                }));
            }
        } catch (err) {
            post('AeroFlux: song position update failed: ' + err + '\n');
        } finally {
            if (task) task.freepeer();
        }
    }, this);
    songTimeTask.schedule(33);
}

function handleTransportSet(msg) {
    if (!session.settings.transportSync || !session.settings.transportToLive) return;
    const payload = msg.payload || {};
    try {
        const liveSet = new LiveAPI('live_set');
        if (Number.isFinite(Number(payload.bpm)) && Number(payload.bpm) > 0) liveSet.set('tempo', Number(payload.bpm));
        if (Number.isFinite(Number(payload.beat)) && Number(payload.beat) >= 0) liveSet.set('current_song_time', Number(payload.beat));
        if (typeof payload.playing === 'boolean') liveSet.call(payload.playing ? 'start_playing' : 'stop_playing');
        if (typeof payload.loop?.enabled === 'boolean') liveSet.set('loop', payload.loop.enabled ? 1 : 0);
        publishTransportState();
    } catch (err) {
        replyError(msg, 'Unable to update Live transport: ' + err);
    }
}

function updateArrangementPreview(beat) {
    if (!session.settings.previewFollow) {
        if (previewEffectId) sendToAerolux(makeMessage(MESSAGE_TYPES.PREVIEW_END, { effectID: previewEffectId }));
        previewEffectId = null;
        previewEffectStartBeat = 0;
        return;
    }
    let active = null;
    for (const clipId in session.clips) {
        const entry = session.clips[clipId];
        if (!entry || !entry.effectId || !entry.liveId) continue;
        const cachedStart = Number(entry.startBeat);
        const cachedLength = Number(entry.lengthBeats);
        if (!Number.isFinite(cachedStart) || !Number.isFinite(cachedLength) || cachedLength <= 0 || beat < cachedStart || beat >= cachedStart + cachedLength) continue;
        const clip = new LiveAPI('id ' + entry.liveId);
        if (!clip.valid) { entry.liveId = null; entry.status = 'missing'; persistSession(); continue; }
        const start = Number(clip.get('start_time'));
        const length = Number(clip.get('length'));
        if (beat >= start && beat < start + length && (!active || start > active.start)) active = { clipId, effectId: entry.effectId, start };
    }
    const nextId = active ? active.effectId : null;
    if (nextId !== previewEffectId) {
        if (previewEffectId) sendToAerolux(makeMessage(MESSAGE_TYPES.PREVIEW_END, { effectID: previewEffectId }));
        previewEffectId = nextId;
        if (active) {
            previewEffectStartBeat = active.start;
            sendToAerolux(makeMessage(MESSAGE_TYPES.PREVIEW_BEGIN, { effectID: active.effectId, clipId: active.clipId, absoluteBeat: beat, effectStartBeat: active.start }));
        } else {
            previewEffectStartBeat = 0;
        }
    }
}

function onTempoChanged() {
    publishTransportState();
}

function onPlayingChanged() {
    publishTransportState();
}

// clip creation/update (aerolux -> ableton) ––––––––––––––––––––––––

function handleClipCreate(msg) {
    const payload = msg.payload || {};
    const midiError = validateMidiPayload(payload.midi);
    if (midiError) { replyError(msg, midiError); return; }
    const target = resolveTargetTrack(payload.trackId, payload.outputID, payload.outputName);
    const trackIndex = target.index;
    if (trackIndex === null) {
        replyError(msg, 'Could not resolve or create a target track.');
        return;
    }

    let startBeat = Number.isFinite(Number(payload.startBeat)) ? Number(payload.startBeat) : 0;
    if (session.settings.transportSync && session.settings.transportFromLive) {
        const liveSet = new LiveAPI('live_set');
        if (Number(liveSet.get('is_playing'))) {
            const currentBeat = Number(liveSet.get('current_song_time'));
            if (Number.isFinite(currentBeat) && currentBeat >= 0) startBeat = currentBeat;
        }
    }
    if (startBeat < 0) { replyError(msg, 'Clip startBeat must be zero or greater.'); return; }
    const lengthBeats = estimateClipLength(payload.midi, payload.lengthBeats);

    const track = new LiveAPI('live_set tracks ' + trackIndex);
    if (findOverlappingClipIndex(trackIndex, startBeat, lengthBeats) !== null) {
        replyError(msg, 'A clip already occupies the requested Arrangement time on this track. Choose another track or start beat.');
        return;
    }
    session.tracks['track-' + target.liveId] = { liveID: target.liveId, name: target.name, mode: target.mode, outputID: payload.outputID || null };
    try {
        track.call('create_midi_clip', startBeat, lengthBeats);
    } catch (err) {
        replyError(msg, 'Live could not create the MIDI clip: ' + err);
        return;
    }

    // Live applies Arrangement creation on a later scheduler turn. Resolving
    // its Clip ID and calling add_new_notes in this same turn can fail with
    // "clipID is not resolvable", leaving behind an empty clip.
    scheduleClipCreateCompletion(msg, {
        trackLiveId: target.liveId,
        trackIndex: trackIndex,
        trackName: target.name,
        startBeat: startBeat,
        lengthBeats: lengthBeats,
        payload: payload,
        attempt: 0,
    }, 50);
}

function scheduleClipCreateCompletion(msg, context, delay) {
    let task;
    task = new Task(function () {
        const taskIndex = pendingClipCreateTasks.indexOf(task);
        if (taskIndex !== -1) pendingClipCreateTasks.splice(taskIndex, 1);
        try { completeClipCreate(msg, context); }
        finally { task.freepeer(); }
    }, this);
    pendingClipCreateTasks.push(task);
    task.schedule(delay);
}

function completeClipCreate(msg, context) {
    const payload = context.payload;
    try {
        let trackIndex = findTrackIndexByLiveId(context.trackLiveId);
        if (trackIndex === null) {
            const capturedTrack = new LiveAPI('live_set tracks ' + context.trackIndex);
            if (capturedTrack.valid && capturedTrack.get('name').toString() === context.trackName) trackIndex = context.trackIndex;
        }
        if (trackIndex === null) trackIndex = findExistingTrackIndexByScriptingName(context.trackName);
        let clipIndex = trackIndex === null
            ? null
            : findClipIndexAtStart(trackIndex, context.startBeat);

        // Live can invalidate a track's scripting ID (and briefly omit a
        // newly-created track from the indexed list) while applying an
        // Arrangement edit. Recover from the clip itself when possible.
        if (clipIndex === null) {
            const location = findCreatedClipLocation(context);
            if (location) {
                trackIndex = location.trackIndex;
                clipIndex = location.clipIndex;
            }
        }

        if ((trackIndex === null || clipIndex === null) && context.attempt < 20) {
            scheduleClipCreateCompletion(msg, Object.assign({}, context, { attempt: context.attempt + 1 }), 50);
            return;
        }
        if (trackIndex === null) throw new Error('The target MIDI track disappeared before the clip was ready.');
        if (clipIndex === null) throw new Error('Live created the clip, but it was not resolvable in Arrangement after creation.');

        const clip = new LiveAPI('live_set tracks ' + trackIndex + ' arrangement_clips ' + clipIndex);
        if (!clip.valid || !clip.id) {
            if (context.attempt < 20) {
                scheduleClipCreateCompletion(msg, Object.assign({}, context, { attempt: context.attempt + 1 }), 50);
                return;
            }
            throw new Error('Live created the clip, but its Clip ID is not resolvable yet.');
        }
        try {
            writeNotesToClip(clip, payload.midi);
        } catch (writeError) {
            try {
                const failedTrack = new LiveAPI('live_set tracks ' + trackIndex);
                if (failedTrack.valid && clip.valid) failedTrack.call('delete_clip', clip);
            } catch (cleanupError) {
                post('AeroFlux: could not remove incomplete MIDI clip: ' + cleanupError + '\n');
            }
            throw new Error('MIDI notes could not be written; the incomplete clip was removed when possible. ' + writeError);
        }

        // The Live Object Model applies add_new_notes asynchronously. Reading
        // the clip in this same scheduler turn can report an empty note list,
        // and deleting it then races Live's pending insertion. Verify only
        // after Live has had a scheduler turn to commit the notes.
        scheduleCreatedClipVerification(msg, context, trackIndex, clipIndex, 150);
        return;
    } catch (err) {
        post('AeroFlux: clip creation failed after Live made the clip: ' + err + '\n');
        replyError(msg, 'Clip was created, but adding its MIDI notes failed: ' + err);
    }
}

function scheduleCreatedClipVerification(msg, context, trackIndex, clipIndex, delay, attempt) {
    attempt = attempt || 0;
    let task;
    task = new Task(function () {
        const taskIndex = pendingClipCreateTasks.indexOf(task);
        if (taskIndex !== -1) pendingClipCreateTasks.splice(taskIndex, 1);
        try {
            const clip = new LiveAPI('live_set tracks ' + trackIndex + ' arrangement_clips ' + clipIndex);
            if (!clip.valid || !clip.id) throw new Error('Live invalidated the new MIDI clip before note verification.');
            const storedMidi = readNotesFromClip(clip);
            if (storedMidi.notes.length !== context.payload.midi.notes.length) {
                if (attempt < 9) {
                    scheduleCreatedClipVerification(msg, context, trackIndex, clipIndex, 100, attempt + 1);
                    return;
                }
                throw new Error('Live stored ' + storedMidi.notes.length + ' of ' + context.payload.midi.notes.length + ' requested notes.');
            }
            finishCreatedClip(msg, context, trackIndex, clip, hashMidi(storedMidi));
        } catch (err) {
            try {
                const track = new LiveAPI('live_set tracks ' + trackIndex);
                const clip = new LiveAPI('live_set tracks ' + trackIndex + ' arrangement_clips ' + clipIndex);
                if (track.valid && clip.valid && clip.id) track.call('delete_clip', clip);
            } catch (cleanupError) {
                post('AeroFlux: could not remove incomplete MIDI clip: ' + cleanupError + '\n');
            }
            post('AeroFlux: created clip note verification failed: ' + err + '\n');
            replyError(msg, 'Clip was created, but adding its MIDI notes failed: ' + err);
        } finally {
            task.freepeer();
        }
    }, this);
    pendingClipCreateTasks.push(task);
    task.schedule(delay);
}

function finishCreatedClip(msg, context, trackIndex, clip, storedMidiHash) {
        const payload = context.payload;
        const resolvedTrack = new LiveAPI('live_set tracks ' + trackIndex);
        const resolvedTrackId = Number(resolvedTrack.id) || context.trackLiveId;
        let resolvedTrackName = context.trackName;
        try { resolvedTrackName = resolvedTrack.get('name').toString(); } catch (err) {}

        const clipKey = mintClipKey();
        session.clips[clipKey] = {
            trackScriptingName: resolvedTrackName,
            trackLiveId: resolvedTrackId,
            startBeat: context.startBeat,
            lengthBeats: context.lengthBeats,
            liveId: clip.id,
            effectId: payload.effectId || null,
            sourceHash: storedMidiHash,
            status: 'linked',
        };
        watchClipNotes(clipKey, session.clips[clipKey]);
        watchTrackClips(resolvedTrackId);
        if (payload.effectId) session.effects[payload.effectId] = { instanceID: payload.effectId, clipID: clipKey, type: payload.effectType || 'kinetic', outputID: payload.outputID || null, midiHash: storedMidiHash, state: 'linked' };
        persistSession();

        sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_CREATED, {
            inReplyToId: msg.id,
            clipId: clipKey,
        }));
        publishSession(null);

        outlet(1, 'linked', clipKey); // ui feedback outlet
}

function handleClipUpdate(msg) {
    const payload = msg.payload || {};
    const midiError = validateMidiPayload(payload.midi);
    if (midiError) { replyError(msg, midiError); return; }
    const entry = session.clips[payload.clipId];
    if (!entry || entry.liveId === null || entry.liveId === undefined) {
        replyError(msg, 'clipId "' + payload.clipId + '" is not currently resolvable in Arrangement.');
        return;
    }
    const clip = new LiveAPI('id ' + entry.liveId);
    if (!clip.valid) { entry.liveId = null; replyError(msg, 'Linked clip no longer exists in Arrangement.'); return; }
    let actualMidi;
    let actualHash;
    try { actualMidi = readNotesFromClip(clip); actualHash = hashMidi(actualMidi); }
    catch (err) { replyError(msg, 'Could not verify the current Live clip before updating: ' + err); return; }
    if (entry.sourceHash && actualHash !== entry.sourceHash) {
        entry.status = 'conflict';
        if (entry.effectId && session.effects[entry.effectId]) session.effects[entry.effectId].state = 'conflict';
        persistSession();
        if (entry.effectId) sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_CHANGED, { clipId: payload.clipId, effectId: entry.effectId, sourceHash: entry.sourceHash, currentHash: actualHash }));
        replyError(msg, 'Conflict: the linked Arrangement clip was edited in Ableton. Import the clip or explicitly resolve the conflict before updating.');
        return;
    }
    unwatchClipNotes(payload.clipId);
    try {
        clip.call('remove_notes_extended', 0, 127, 0, 999999); // clear existing then rewrite
        writeNotesToClip(clip, payload.midi);
        const storedMidi = readNotesFromClip(clip);
        if (storedMidi.notes.length !== payload.midi.notes.length) {
            throw new Error('Live stored ' + storedMidi.notes.length + ' of ' + payload.midi.notes.length + ' requested notes.');
        }
        entry.sourceHash = hashMidi(storedMidi);
    } catch (writeError) {
        let rollbackError = null;
        try {
            clip.call('remove_notes_extended', 0, 127, 0, 999999);
            writeNotesToClip(clip, actualMidi);
            const restoredMidi = readNotesFromClip(clip);
            if (restoredMidi.notes.length !== actualMidi.notes.length) throw new Error('Live did not restore all original notes.');
            entry.sourceHash = hashMidi(restoredMidi);
        } catch (err) { rollbackError = err; }
        entry.status = rollbackError ? 'conflict' : 'linked';
        persistSession();
        watchClipNotes(payload.clipId, entry);
        replyError(msg, 'Could not update the MIDI clip: ' + writeError + (rollbackError ? '; restoring the previous MIDI also failed: ' + rollbackError : '; previous MIDI was restored.'));
        return;
    }
    entry.status = 'linked';
    if (entry.effectId && session.effects[entry.effectId]) {
        session.effects[entry.effectId].midiHash = entry.sourceHash;
        session.effects[entry.effectId].state = 'linked';
    }
    persistSession();
    watchClipNotes(payload.clipId, entry);

    sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_UPDATED, { inReplyToId: msg.id, clipId: payload.clipId }));
    publishSession(null);
}

function hashMidi(midi) {
    const notes = (midi && midi.notes || []).map(function (n) {
        return { pitch: Number(n.pitch), start: Number(Number(n.start).toFixed(6)), duration: Number(Number(n.duration).toFixed(6)), velocity: Number(n.velocity), muted: !!n.muted };
    }).sort(function (a, b) { return a.start - b.start || a.pitch - b.pitch || a.duration - b.duration; });
    const text = JSON.stringify({ notes: notes });
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
    return (hash >>> 0).toString(16).padStart(8, '0');
}

function validateMidiPayload(midi) {
    if (!midi || midi.format !== 'aerolux-midi' || !Array.isArray(midi.notes)) return 'MIDI payload must use the aerolux-midi format with a notes array.';
    for (let i = 0; i < midi.notes.length; i++) {
        const note = midi.notes[i];
        if (!note || !Number.isFinite(Number(note.pitch)) || Number(note.pitch) < 0 || Number(note.pitch) > 127 ||
            !Number.isFinite(Number(note.start)) || Number(note.start) < 0 ||
            !Number.isFinite(Number(note.duration)) || Number(note.duration) <= 0 ||
            !Number.isFinite(Number(note.velocity)) || Number(note.velocity) < 1 || Number(note.velocity) > 127) {
            return 'MIDI note ' + i + ' has an invalid pitch, start, duration, or velocity.';
        }
    }
    return null;
}

function writeNotesToClip(clip, midi) {
    if (!midi || !midi.notes || !midi.notes.length) return;
    const notesValue = { notes: midi.notes.map(function (n) {
        return {
            pitch: n.pitch,
            start_time: n.start,
            duration: n.duration,
            velocity: n.velocity,
            mute: n.muted ? 1 : 0,
        };
    }) };
    const wrapperDict = new Dict();
    let cleanupTask = null;
    try {
        // add_new_notes requires the notes array as a nested Dict value; a
        // top-level Dict.parse() can flatten the array of note dictionaries.
        wrapperDict.setparse('payload', JSON.stringify(notesValue));
        const notesDict = wrapperDict.get('payload');
        // LiveAPI.call expects the nested Dict wrapper itself. Retain both
        // wrappers through a later scheduler turn so Live cannot observe a
        // Dict that was freed immediately after call() returned.
        pendingNoteDicts.push(wrapperDict, notesDict);
        clip.call('add_new_notes', notesDict);
        cleanupTask = new Task(function () {
            const i = pendingNoteDicts.indexOf(wrapperDict);
            if (i !== -1) pendingNoteDicts.splice(i, 2);
            try { notesDict.clear(); } catch (err) {}
            try { wrapperDict.clear(); } catch (err) {}
            cleanupTask.freepeer();
        }, this);
        cleanupTask.schedule(100);
    } finally {
        if (!cleanupTask) wrapperDict.clear();
    }
}

function estimateClipLength(midi, requestedLength) {
    if (Number.isFinite(Number(requestedLength)) && Number(requestedLength) > 0) return Number(requestedLength);
    if (!midi || !midi.notes || !midi.notes.length) return 4; // default 1 bar @ 4/4
    let maxEnd = 0;
    for (const n of midi.notes) maxEnd = Math.max(maxEnd, n.start + n.duration);
    return Math.max(1, Math.ceil(maxEnd));
}

function resolveTargetTrack(trackId, outputID, outputName) {
    const liveSet = new LiveAPI('live_set');
    if (trackId != null && Number.isFinite(Number(trackId))) {
        for (let i = 0; i < liveSet.getcount('tracks'); i++) {
            const t = new LiveAPI('live_set tracks ' + i);
            if (t.valid && Number(t.id) === Number(trackId)) return { index: i, liveId: t.id, name: t.get('name').toString(), mode: 'existing' };
        }
    }
    // A device-targeted send must always resolve to its own managed track,
    // independent of the general selected/ask routing preference. This keeps
    // simultaneous Launchpads from sharing a track or replacing one another.
    if (outputID) {
        const name = resolveManagedTrackName(outputID, outputName);
        const index = findTrackIndexByScriptingName(name);
        const t = new LiveAPI('live_set tracks ' + index);
        return { index, liveId: t.id, name: t.get('name').toString(), mode: 'managed' };
    }
    const mode = session.settings.trackMode || 'automatic';
    if (mode === 'selected' || mode === 'ask') {
        const selected = new LiveAPI('live_set view').get('selected_track');
        const selectedId = Array.isArray(selected) ? Number(selected[1]) : Number(selected);
        for (let i = 0; i < liveSet.getcount('tracks'); i++) {
            const t = new LiveAPI('live_set tracks ' + i);
            if (t.valid && Number(t.id) === selectedId && Number(t.get('is_audio_track')) === 0) return { index: i, liveId: t.id, name: t.get('name').toString(), mode: 'existing' };
        }
        return { index: null, liveId: null, name: null, mode: 'existing' };
    }
    const index = findTrackIndexByScriptingName('[Aerolux]');
    const t = new LiveAPI('live_set tracks ' + index);
    return { index, liveId: t.id, name: t.get('name').toString(), mode: 'managed' };
}

function resolveManagedTrackName(outputID, outputName) {
    if (!outputID) return '[Aerolux]';

    for (const key in session.tracks) {
        const registered = session.tracks[key];
        if (!registered || registered.mode !== 'managed' || registered.outputID !== outputID) continue;
        const index = findTrackIndexByLiveId(registered.liveID);
        if (index !== null) return new LiveAPI('live_set tracks ' + index).get('name').toString();
        const byName = findExistingTrackIndexByScriptingName(registered.name);
        if (byName !== null) return registered.name;
    }

    const legacyIndex = findExistingTrackIndexByScriptingName('[Aerolux]');
    if (legacyIndex !== null) {
        const legacyTrack = new LiveAPI('live_set tracks ' + legacyIndex);
        const outputAssigned = Object.keys(session.tracks).some(function (key) {
            const registered = session.tracks[key];
            return registered && Number(registered.liveID) === Number(legacyTrack.id) && registered.outputID && registered.outputID !== outputID;
        });
        if (!outputAssigned) return '[Aerolux]';
    }

    const label = String(outputName || 'Output').replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 24) || 'Output';
    const idSuffix = String(outputID).replace(/[^a-zA-Z0-9]/g, '').slice(-5) || 'local';
    return '[Aerolux] ' + label + ' (' + idSuffix + ')';
}

function findTrackIndexByScriptingName(name) {
    const liveSet = new LiveAPI('live_set');
    const trackCount = liveSet.getcount('tracks');
    for (let i = 0; i < trackCount; i++) {
        const track = new LiveAPI('live_set tracks ' + i);
        if (track.get('name').toString() === name) return i;
    }
    // not found -> create it
    liveSet.call('create_midi_track', -1);
    const newIndex = liveSet.getcount('tracks') - 1;
    const newTrack = new LiveAPI('live_set tracks ' + newIndex);
    newTrack.set('name', name);
    return newIndex;
}

function handleClipDelete(msg) {
    const clipId = msg.payload && msg.payload.clipId;
    const entry = session.clips[clipId];
    if (!entry || !entry.liveId) { replyError(msg, 'Unknown or unresolved clipId: ' + clipId); return; }
    const clip = new LiveAPI('id ' + entry.liveId);
    if (clip.valid) {
        const trackId = resolveContainingTrackId(clip);
        const track = trackId ? new LiveAPI('id ' + trackId) : null;
        if (!track || !track.valid) { replyError(msg, 'Could not resolve the clip track for deletion.'); return; }
        track.call('delete_clip', clip);
    }
    unwatchClipNotes(clipId);
    if (entry.effectId) delete session.effects[entry.effectId];
    delete session.clips[clipId];
    persistSession();
    sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_DELETED, { inReplyToId: msg.id, clipId }));
    publishSession(null);
}

function handleClipUnlink(msg) {
    const clipId = msg.payload && msg.payload.clipId;
    const entry = session.clips[clipId];
    if (!entry) { replyError(msg, 'Unknown clipId: ' + clipId); return; }
    if (entry.effectId) delete session.effects[entry.effectId];
    entry.effectId = null;
    entry.status = 'unlinked';
    persistSession();
    sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_UNLINKED, { inReplyToId: msg.id, clipId }));
    publishSession(null);
}

function publishSession(msg) {
    persistSession();
    sendToAerolux(makeMessage(MESSAGE_TYPES.SESSION_STATE, { inReplyToId: msg && msg.id, session }));
}

function findClipIndexAtStart(trackIndex, startBeat, expectedLength) {
    const track = new LiveAPI('live_set tracks ' + trackIndex);
    if (!track.valid) {
        post('AeroFlux: invalid track while locating clip.\n');
        return null;
    }
    let clipCount;
    try {
        clipCount = track.getcount('arrangement_clips');
    } catch (err) {
        post('AeroFlux: could not read arrangement_clips while locating clip.\n');
        return null;
    }

    for (let c = 0; c < clipCount; c++) {
        const clip = new LiveAPI('live_set tracks ' + trackIndex + ' arrangement_clips ' + c);
        if (!clip.valid) { continue; }
        const clipStart = Number(clip.get('start_time'));
        const clipLength = Number(clip.get('length'));
        if (
            Number.isFinite(clipStart) &&
            Math.abs(clipStart - startBeat) < 0.001 &&
            (!Number.isFinite(expectedLength) || Math.abs(clipLength - expectedLength) < 0.02)
        ) {
            return c;
        }
    }
    return null;
}

function findCreatedClipLocation(context) {
    const liveSet = new LiveAPI('live_set');
    const matches = [];
    for (let trackIndex = 0; trackIndex < liveSet.getcount('tracks'); trackIndex++) {
        const track = new LiveAPI('live_set tracks ' + trackIndex);
        if (!track.valid) continue;
        const clipIndex = findClipIndexAtStart(trackIndex, context.startBeat, context.lengthBeats);
        if (clipIndex === null) continue;
        let trackName = '';
        try { trackName = track.get('name').toString(); } catch (err) {}
        matches.push({ trackIndex, clipIndex, trackName });
    }
    const namedMatches = matches.filter(match => match.trackName === context.trackName);
    if (namedMatches.length === 1) return namedMatches[0];
    return matches.length === 1 ? matches[0] : null;
}

function findTrackIndexByLiveId(liveId) {
    const wantedId = Number(liveId);
    if (!Number.isFinite(wantedId) || wantedId <= 0) return null;
    const liveSet = new LiveAPI('live_set');
    for (let index = 0; index < liveSet.getcount('tracks'); index++) {
        const track = new LiveAPI('live_set tracks ' + index);
        if (track.valid && Number(track.id) === wantedId) return index;
    }
    return null;
}

function findExistingTrackIndexByScriptingName(name) {
    if (!name) return null;
    const liveSet = new LiveAPI('live_set');
    for (let index = 0; index < liveSet.getcount('tracks'); index++) {
        const track = new LiveAPI('live_set tracks ' + index);
        if (track.valid && track.get('name').toString() === name) return index;
    }
    return null;
}

function findOverlappingClipIndex(trackIndex, startBeat, lengthBeats) {
    const track = new LiveAPI('live_set tracks ' + trackIndex);
    let count = 0;
    try { count = track.getcount('arrangement_clips'); } catch (err) { return null; }
    for (let i = 0; i < count; i++) {
        const clip = new LiveAPI('live_set tracks ' + trackIndex + ' arrangement_clips ' + i);
        if (!clip.valid) continue;
        const existingStart = Number(clip.get('start_time'));
        const existingEnd = existingStart + Number(clip.get('length'));
        if (startBeat < existingEnd - 0.000001 && existingStart < startBeat + lengthBeats - 0.000001) return i;
    }
    return null;
}

function trackMode(mode) {
    if (typeof mode === 'number') mode = ['automatic', 'selected', 'ask'][mode] || 'automatic';
    if (mode !== 'automatic' && mode !== 'selected' && mode !== 'ask') {
        outlet(1, 'link-status', 'Track mode must be automatic, selected, or ask.');
        return;
    }
    session.settings.trackMode = mode;
    publishSession(null);
}

function publishTrackMode() {
    const index = ['automatic', 'selected', 'ask'].indexOf(session.settings.trackMode);
    outlet(1, 'track-mode', index < 0 ? 0 : index);
}

function transportSync(enabled) {
    const value = Number(enabled);
    if (enabled !== true && enabled !== false && value !== 0 && value !== 1) return;
    session.settings.transportSync = enabled === true || value === 1;
    publishTransportSync();
    publishSession(null);
    if (session.settings.transportSync && session.settings.transportFromLive) publishTransportState();
}

function publishTransportSync() {
    outlet(1, 'transport-sync', session.settings.transportSync ? 1 : 0);
}

function transportFromLive(enabled) {
    const value = Number(enabled);
    if (enabled !== true && enabled !== false && value !== 0 && value !== 1) return;
    session.settings.transportFromLive = enabled === true || value === 1;
    outlet(1, 'transport-from-live', session.settings.transportFromLive ? 1 : 0);
    publishSession(null);
    if (session.settings.transportSync && session.settings.transportFromLive) publishTransportState();
}

function transportToLive(enabled) {
    const value = Number(enabled);
    if (enabled !== true && enabled !== false && value !== 0 && value !== 1) return;
    session.settings.transportToLive = enabled === true || value === 1;
    outlet(1, 'transport-to-live', session.settings.transportToLive ? 1 : 0);
    publishSession(null);
}

function previewFollow(enabled) {
    const value = Number(enabled);
    if (enabled !== true && enabled !== false && value !== 0 && value !== 1) return;
    session.settings.previewFollow = enabled === true || value === 1;
    publishPreviewFollow();
    publishSession(null);
    updateArrangementPreview(transportState.beat);
}

function publishPreviewFollow() {
    outlet(1, 'preview-follow', session.settings.previewFollow ? 1 : 0);
}

// link flow (ableton -> aerolux, user-initiated) –––––––––––––––––––

function handleLinkSelectedClip(requestMsg) {
    if (!bridgeConnected) {
        if (requestMsg) replyError(requestMsg, 'Aerolux is not connected.');
        outlet(1, 'link-status', 'Not connected to Aerolux.');
        return;
    }

    const view = new LiveAPI('live_set view');

    let detailClip;
    try {
        detailClip = view.get('detail_clip');
    } catch (err) {
        if (requestMsg) replyError(requestMsg, 'No Arrangement clip is selected.');
        outlet(1, 'link-status', 'No clip selected.');
        return;
    }

    /*
     * detail_clip is a clip child of song.view.
     * when nothing is shown in detail view, live returns an invalid object.
     */
    let clipId = null;
    if (typeof detailClip === 'number') {
        clipId = detailClip;
    } else if (Array.isArray(detailClip)) {
        if (detailClip.length >= 2) {
            clipId = Number(detailClip[1]);
        } else if (detailClip.length === 1) {
            clipId = Number(detailClip[0]);
        }
    }
    if (!clipId || !Number.isFinite(clipId) || clipId === 0) {
        if (requestMsg) replyError(requestMsg, 'No Arrangement clip is selected.');
        outlet(1, 'link-status', 'No clip selected.');
        return;
    }

    const clip = new LiveAPI('id ' + clipId);
    if (!clip.valid) {
        if (requestMsg) replyError(requestMsg, 'No Arrangement clip is selected.');
        outlet(1, 'link-status', 'No clip selected.');
        return;
    }

    let isMidiClip;
    try {
        isMidiClip = Number(clip.get('is_midi_clip'));
    } catch (err) {
        outlet(1, 'link-status', 'Could not inspect selected clip.');
        return;
    }
    if (!isMidiClip) {
        if (requestMsg) replyError(requestMsg, 'Selected clip is not a MIDI clip.');
        outlet(1, 'link-status', 'Not a MIDI clip.');
        return;
    }

    let clipKey = null;
    for (const key in session.clips) {
        const entry = session.clips[key];
        if (
            entry &&
            entry.liveId !== null &&
            entry.liveId !== undefined &&
            entry.liveId === clip.id
        ) {
            clipKey = key;
            break;
        }
    }

    if (!clipKey) {
        clipKey = mintClipKey();
        const trackName = resolveContainingTrackName(clip);
        const startBeat = Number(clip.get('start_time'));
        session.clips[clipKey] = {
            trackScriptingName: trackName,
            trackLiveId: resolveContainingTrackId(clip),
            startBeat: startBeat,
            lengthBeats: Number(clip.get('length')) || 0,
            liveId: clip.id,
            effectId: null,
            sourceHash: null,
            status: 'linked',
        };
        persistSession();
    }

    let midi;
    try { midi = readNotesFromClip(clip); }
    catch (err) {
        if (requestMsg) replyError(requestMsg, 'Could not read selected clip MIDI: ' + err);
        outlet(1, 'link-status', 'Could not read clip MIDI.');
        return;
    }
    const lengthBeats = Number(clip.get('length')) || 0;
    session.clips[clipKey].sourceHash = hashMidi(midi);
    session.clips[clipKey].lengthBeats = lengthBeats;
    session.clips[clipKey].trackLiveId = resolveContainingTrackId(clip);
    persistSession();
    watchClipNotes(clipKey, session.clips[clipKey]);
    watchTrackClips(session.clips[clipKey].trackLiveId);
    const liveSet = new LiveAPI('live_set');
    sendToAerolux(
        makeMessage(MESSAGE_TYPES.CLIP_IMPORT, {
            inReplyToId: requestMsg ? requestMsg.id : null,
            clipId: clipKey,
            trackId: resolveContainingTrackId(clip),
            midi: midi,
            bpm: Number(liveSet.get('tempo')) || 120,
            lengthBeats,
        })
    );
    outlet(1, 'link-status', 'Clip sent to Aerolux.');
}

function resolveContainingTrackName(clip) {
    const liveSet = new LiveAPI('live_set');
    const trackCount = liveSet.getcount('tracks');
    for (let i = 0; i < trackCount; i++) {
        const track = new LiveAPI('live_set tracks ' + i);
        if (!track.valid) { continue; }
        if (trackContainsClip(track, i, clip.id)) return track.get('name').toString();
    }
    return 'Unknown Track';
}

function resolveContainingTrackId(clip) {
    const liveSet = new LiveAPI('live_set');
    for (let i = 0; i < liveSet.getcount('tracks'); i++) {
        const track = new LiveAPI('live_set tracks ' + i);
        if (trackContainsClip(track, i, clip.id)) return track.id;
    }
    return null;
}

function trackContainsClip(track, trackIndex, clipId) {
    let arrangementCount = 0;
    try { arrangementCount = track.getcount('arrangement_clips'); } catch (err) {}
    for (let index = 0; index < arrangementCount; index++) {
        const candidate = new LiveAPI('live_set tracks ' + trackIndex + ' arrangement_clips ' + index);
        if (candidate.valid && Number(candidate.id) === Number(clipId)) return true;
    }
    let slotCount = 0;
    try { slotCount = track.getcount('clip_slots'); } catch (err) {}
    for (let index = 0; index < slotCount; index++) {
        const candidate = new LiveAPI('live_set tracks ' + trackIndex + ' clip_slots ' + index + ' clip');
        if (candidate.valid && Number(candidate.id) === Number(clipId)) return true;
    }
    return false;
}

function readNotesFromClip(clip) {
    if (!Number(clip.get('is_midi_clip'))) {
        return { format: 'aerolux-midi', version: 1, ppqn: 480, notes: [], };
    }

    let raw;
    try {
        raw = clip.call('get_all_notes_extended');
    } catch (err) {
        throw new Error('get_all_notes_extended failed: ' + err);
    }

    let parsed;
    try {
        parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!parsed || typeof parsed !== 'object') throw new Error('Live returned no notes dictionary.');
    } catch (err) {
        throw new Error('get_all_notes_extended returned invalid JSON: ' + err);
    }

    let rawNotes = parsed.notes || [];
    if (!Array.isArray(rawNotes)) {
        rawNotes = rawNotes && typeof rawNotes === 'object'
            ? (rawNotes.pitch !== undefined ? [rawNotes] : Object.keys(rawNotes).sort().map(function (key) { return rawNotes[key]; }))
            : [];
    }
    const notes = rawNotes.map(function (n) {
        return { pitch: n.pitch, start: n.start_time, duration: n.duration, velocity: n.velocity, muted: !!n.mute, };
    });
    return { format: 'aerolux-midi', version: 1, ppqn: 480, notes: notes, };
}

// preview begin/end (aerolux -> ableton) –––––––––––––––––––––––––––

function handlePreviewBegin(msg) {
    // immediately push one position update so aerolux isn't waiting for
    // the next song-time change to hear back
    onSongTimeChanged();
}

function handlePreviewEnd(msg) {
    const effectId = msg && msg.payload && msg.payload.effectID;
    if (!effectId || !previewEffectId || effectId === previewEffectId) {
        previewEffectId = null;
        previewEffectStartBeat = 0;
    }
}

// dispatch –––––––––––––––––––––––––––––––––––––––––––––––––––––––––

function sendToAerolux(message) {
    if (!message || typeof message.type !== 'string' || !message.type) {
        post('AeroFlux: refusing to send a bridge message without a type. Check the local protocol table.\n');
        return;
    }
    post('out: ' + message.type + '\n');
    const json = JSON.stringify(message);
    if (json.length <= MAX_ATOM_JSON_CHARS) {
        outlet(0, 'aerolux', json);
        return;
    }
    const partCount = Math.ceil(json.length / MAX_ATOM_JSON_CHARS);
    for (let index = 0; index < partCount; index++) {
        outlet(0, 'aerolux_chunk', message.id, index, partCount, json.slice(index * MAX_ATOM_JSON_CHARS, (index + 1) * MAX_ATOM_JSON_CHARS));
    }
}

function aerolux_chunk(messageId, index, total, chunk) {
    const now = Date.now();
    for (const id in inboundJsonChunks) {
        if (now - inboundJsonChunks[id].createdAt > CHUNK_SET_TIMEOUT_MS) delete inboundJsonChunks[id];
    }
    const key = String(messageId);
    const partIndex = Number(index);
    const partCount = Number(total);
    if (!key || !Number.isInteger(partIndex) || !Number.isInteger(partCount) || partIndex < 0 || partIndex >= partCount || partCount < 1 || partCount > MAX_CHUNK_PARTS) return;
    let entry = inboundJsonChunks[key];
    if (!entry || entry.total !== partCount) {
        entry = inboundJsonChunks[key] = { total: partCount, parts: new Array(partCount), received: 0, createdAt: now };
        const keys = Object.keys(inboundJsonChunks);
        if (keys.length > MAX_INBOUND_CHUNK_SETS) delete inboundJsonChunks[keys[0]];
    }
    if (entry.parts[partIndex] === undefined) entry.received++;
    entry.parts[partIndex] = String(chunk);
    if (entry.received !== entry.total) return;
    delete inboundJsonChunks[key];
    aerolux(entry.parts.join(''));
}

function replyError(inReplyToMsg, reason) {
    sendToAerolux(makeMessage(MESSAGE_TYPES.ERROR, { inReplyToId: inReplyToMsg.id, reason: reason }));
}

// called on inlet 0 when bridge-net.js forwards "aerolux <jsonstring>".
function aerolux(jsonString) {
    let msg;

    try {
        msg = JSON.parse(jsonString);
    } catch (err) {
        post('AeroFlux: received malformed JSON from bridge-net.js (' + String(jsonString).length + ' chars): ' + String(jsonString).slice(0, 240) + '\n');
        return;
    }

    const validation = validateMessage(msg);
    if (!validation.ok) {
        post('AeroFlux: received invalid message, dropping: ' + validation.reason + '\n');
        if (msg && msg.id) replyError(msg, validation.reason);
        return;
    }

    try {
    switch (msg.type) {
        case MESSAGE_TYPES.BRIDGE_CONNECTED:
            bridgeConnected = true;
            outlet(1, 'connection-status', 1);
            previewEffectId = null;
            previewEffectStartBeat = 0;
            publishTransportState();
            publishSession(null);
            break;

        case MESSAGE_TYPES.BRIDGE_DISCONNECTED:
            bridgeConnected = false;
            outlet(1, 'connection-status', 0);
            previewEffectId = null;
            previewEffectStartBeat = 0;
            break;

        case MESSAGE_TYPES.BRIDGE_ERROR:
            post('AeroFlux: bridge error: ' + ((msg.payload && msg.payload.error) || 'connection failed') + '\n');
            break;

        case MESSAGE_TYPES.CONNECTION_HELLO:
            sendToAerolux(makeMessage(MESSAGE_TYPES.CONNECTION_ACK, { peer: 'aerolux-live', protocolVersion: PROTOCOL_VERSION, inReplyToId: msg.id }));
            publishTransportState();
            publishSession(msg);
            break;
        case MESSAGE_TYPES.CONNECTION_PING:
            sendToAerolux(makeMessage(MESSAGE_TYPES.CONNECTION_PONG, { inReplyToId: msg.id, sentAt: msg.payload && msg.payload.sentAt }));
            break;
        case MESSAGE_TYPES.CONNECTION_ACK:
        case MESSAGE_TYPES.CONNECTION_PONG:
            break;

        case MESSAGE_TYPES.TRANSPORT_SET:
            handleTransportSet(msg);
            break;

        case MESSAGE_TYPES.PREVIEW_POSITION:
            break;

        case MESSAGE_TYPES.CLIP_CREATE:
            handleClipCreate(msg);
            break;

        case MESSAGE_TYPES.CLIP_UPDATE:
            handleClipUpdate(msg);
            break;
        case MESSAGE_TYPES.CLIP_LINKED:
            if (msg.payload && msg.payload.clipId && msg.payload.effectId && session.clips[msg.payload.clipId]) {
                const entry = session.clips[msg.payload.clipId];
                const previousEffectId = entry.effectId;
                if (previousEffectId && previousEffectId !== msg.payload.effectId) delete session.effects[previousEffectId];
                entry.effectId = msg.payload.effectId;
                entry.status = 'linked';
                session.effects[msg.payload.effectId] = { instanceID: msg.payload.effectId, clipID: msg.payload.clipId, type: 'kinetic', outputID: null, midiHash: entry.sourceHash || null, state: 'linked' };
                persistSession();
                if (msg.payload.inReplyToId) {
                    sendToAerolux(makeMessage(MESSAGE_TYPES.CLIP_LINKED, {
                        inReplyToId: msg.payload.inReplyToId,
                        clipId: msg.payload.clipId,
                        effectId: msg.payload.effectId,
                    }));
                }
                publishSession(null);
            } else if (msg.payload && msg.payload.inReplyToId) {
                sendToAerolux(makeMessage(MESSAGE_TYPES.ERROR, {
                    inReplyToId: msg.payload.inReplyToId,
                    reason: 'The selected clip link could not be resolved in the Live session.',
                }));
            }
            break;
        case MESSAGE_TYPES.CLIP_DELETE:
            handleClipDelete(msg);
            break;
        case MESSAGE_TYPES.CLIP_UNLINK:
            handleClipUnlink(msg);
            break;
        case MESSAGE_TYPES.SESSION_REQUEST:
            publishSession(msg);
            break;
        case MESSAGE_TYPES.ERROR:
            if (msg.payload && msg.payload.inReplyToId) {
                sendToAerolux(makeMessage(MESSAGE_TYPES.ERROR, {
                    inReplyToId: msg.payload.inReplyToId,
                    reason: msg.payload.reason || 'Aerolux could not complete the bridge request.',
                }));
            }
            break;
        case MESSAGE_TYPES.CLIP_LINK:
            handleLinkSelectedClip(msg);
            break;

        case MESSAGE_TYPES.PREVIEW_BEGIN:
            handlePreviewBegin(msg);
            break;

        case MESSAGE_TYPES.PREVIEW_END:
            handlePreviewEnd(msg);
            break;

        case MESSAGE_TYPES.TRANSPORT_STATE:
        case MESSAGE_TYPES.TRANSPORT_POSITION:
        case MESSAGE_TYPES.CLIP_CREATED:
        case MESSAGE_TYPES.CLIP_UPDATED:
        case MESSAGE_TYPES.CLIP_DELETED:
        case MESSAGE_TYPES.CLIP_UNLINKED:
        case MESSAGE_TYPES.CLIP_IMPORT:
        case MESSAGE_TYPES.CLIP_CHANGED:
        case MESSAGE_TYPES.CLIP_MISSING:
        case MESSAGE_TYPES.SESSION_STATE:
            break;

        default:
            post('AeroFlux: no handler for message type "' + msg.type + '"\n');
    }
    } catch (err) {
        post('AeroFlux: handler for "' + msg.type + '" failed: ' + err + '\n');
        if (msg.id) replyError(msg, 'Bridge handler failed: ' + err);
    }
}

// ui inlet (inlet 1) –––––––––––––––––––––––––––––––––––––––––––––––

function linkSelected() {
    handleLinkSelectedClip(null);
}

// persistence ––––––––––––––––––––––––––––––––––––––––––––––––––––––
var aerolux_session = encodeURIComponent(JSON.stringify(session));

function persistSession() {
    aerolux_session = encodeURIComponent(serializeSession());
    outlet(1, 'session', aerolux_session);
}

function restoreSession() {
    let stored = aerolux_session;
    try { if (typeof stored === 'string' && stored.indexOf('%7B') === 0) stored = decodeURIComponent(stored); } catch (err) { post('AeroFlux: could not decode saved session.\n'); }
    deserializeSession(stored);
    publishTrackMode();
    publishTransportSync();
    outlet(1, 'transport-from-live', session.settings.transportFromLive ? 1 : 0);
    outlet(1, 'transport-to-live', session.settings.transportToLive ? 1 : 0);
    publishPreviewFollow();
}

function restore_session(storedValue) {
    if (typeof storedValue === 'string' && storedValue) aerolux_session = storedValue;
    restoreSession();
}

// bootstrap ––––––––––––––––––––––––––––––––––––––––––––––––––––––––

let deviceReady = false;

function onDeviceReady() {
    if (deviceReady) return;
    deviceReady = true;
    restoreSession();
    initTransportObserver();
    watchSongTracks();
    post('AeroFlux: live-side.js ready.\n');
}
