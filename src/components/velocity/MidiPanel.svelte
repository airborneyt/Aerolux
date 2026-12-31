<!-- src/components/velocity/MidiPanel.svelte -->
<!-- to be rewritten entirely! use midi-layout calculation instead -->
<script>
import { trackImpressionsEvent, trackGradientExport } from '../../lib/aerolux/impressions/index.js';
import { onMount, onDestroy } from 'svelte';
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readFile, writeFile } from '@tauri-apps/plugin-fs';
import { editor, gradResult } from '../../stores/velocity.svelte.js';
import {
    parseMidiFile, detectGradient, injectGradient,
    buildAnimFrame,
    NOTE_TO_CELL, CELL_TO_NOTE, noteName,
} from '../../lib/aerolux/velocity/midi.js';
import { toHex } from '../../lib/aerolux/velocity/palette.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { playSound } from '../../lib/aerolux/sound.js';
import StatusPill from '../shared/StatusPill.svelte';
import { t } from '../../stores/locale.svelte.js';

let midiStatus      = $state({ state: '', text: '', labelKey: 'velocity.midiNotConnected' });
let devices         = $state([]);
let selectedDevice  = $state('');
let connected       = $state(false);

let injectedGradient = null;
let loadedMidiBytes   = null;
let parsedMidiData    = null;
let detectedGradVels  = $state([]);
let injectedMidiBytes = null;

let fileStatus = $state(null);
let showGradPreview = $state(false);
let showPadPreview  = $state(false);

let animating    = $state(false);
let animFrame    = 0;
let animTimer    = null;
let animSpeed    = $state(200);

let lpSpeedMode  = $state('ms');
let lpBpm        = $state(120);
let lpSubdiv     = $state(1);
let lpTapTimes   = [];


async function listDevices() {
    try {
        devices = await invoke('midi_list_devices');
        if (devices.length && !selectedDevice) selectedDevice = devices[0];
    } catch (e) {
        midiStatus = { state: 'error', text: t('velocity.midiUnavailable', { error: e }) };
    }
}

async function connect() {
    if (!selectedDevice) return;
    try {
        midiStatus = { state: 'busy', text: '', labelKey: 'velocity.midiConnecting' };
        await invoke('midi_connect', { deviceId: selectedDevice });
        connected = true;
        midiStatus = { state: 'ok', text: selectedDevice };
        showToast(t('toasts.velocity.midiConnected'), 'success');
        playSound('midiSuccess');
        await sendGradient();
    } catch (e) {
        midiStatus = { state: 'error', text: t('velocity.midiConnectFailed', { error: e }) };
        playSound('midiFail');
    }
}

async function sendGradient() {
    if (!connected) return;
    const gr = gradResult();
    const palette = editor.palette;
    const padState = [];
    // Static preview rows, top to bottom of the block: steps 1-8 on
    // sysex row 5 (pads 51-58), 9-16 on row 4 (41-48), 17-24 on row 3
    // (31-38) and 25-32 on row 2 (21-28). Send black for steps beyond
    // the current gradient so shrinking a gradient cannot leave stale
    // lit pads behind on rows the preview no longer uses.
    for (let step = 0; step < 32; step++) {
        const note = 51 - Math.floor(step / 8) * 10 + (step % 8);
        const velocity = gr[step]?.velocity;
        const c = velocity != null ? (palette[velocity] ?? palette[0]) : null;
        padState.push(c ? { note, r: c.r, g: c.g, b: c.b } : { note, r: 0, g: 0, b: 0 });
    }
    try {
        await invoke('midi_send_pad_state', { pads: padState });
    } catch (e) {
        console.warn('MIDI send error:', e);
    }
}

async function clearPads() {
    if (!connected) return;
    try {
        await invoke('midi_clear_pads');
        showToast(t('toasts.velocity.padsCleared'), 'info', 1500);
    } catch (e) {
        showToast(t('toasts.velocity.clearFailed', { error: e }), 'error');
    }
}

$effect(() => {
    const _dep = gradResult();
    if (connected) sendGradient();
});

const bpmToMs = $derived(Math.round((60000 / lpBpm) * lpSubdiv));

function tapTempo() {
    const now = performance.now();
    lpTapTimes.push(now);
    if (lpTapTimes.length > 1 && now - lpTapTimes[lpTapTimes.length - 2] > 3000)
        lpTapTimes = [now];
    if (lpTapTimes.length > 4) lpTapTimes.shift();
    if (lpTapTimes.length < 2) { showToast(t('toasts.velocity.tapAgain'), 'info', 800); return; }
    let total = 0;
    for (let i = 1; i < lpTapTimes.length; i++) total += lpTapTimes[i] - lpTapTimes[i-1];
    lpBpm = Math.max(20, Math.min(300, Math.round(60000 / (total / (lpTapTimes.length - 1)))));
    showToast(t('toasts.velocity.bpm', { bpm: lpBpm }), 'info', 1200);
}


function startAnim() {
    if (animating) return;
    animating  = true;
    animFrame  = 0;
    const interval = lpSpeedMode === 'bpm' ? bpmToMs : animSpeed;
    const tick = async () => {
        if (!animating) return;
        const leds = buildAnimFrame(animFrame++, gradResult(), editor.palette);
        const pads = leds.map(({ note, r, g, b }) => ({ note, r, g, b }));
        try { await invoke('midi_send_pad_state', { pads }); } catch {}
        animTimer = setTimeout(tick, interval);
    };
    tick();
}

function stopAnim() {
    animating = false;
    clearTimeout(animTimer);
    animTimer = null;
    sendGradient();
}


async function loadMidiFile() {
    const path = await open({ filters: [{ name: 'MIDI', extensions: ['mid','midi'] }] });
    if (!path) return;
    try {
        const bytes      = await readFile(path);
        loadedMidiBytes  = bytes;
        parsedMidiData   = parseMidiFile(bytes);
        detectedGradVels = detectGradient(parsedMidiData.noteOns);
        fileStatus       = t('velocity.midiStepsDetected', { count: detectedGradVels.length });
        showGradPreview  = true;
        showPadPreview   = true;
        trackImpressionsEvent('transfer.import', { format: 'midi' });
        showToast(t('toasts.velocity.midiLoaded', { count: detectedGradVels.length }), 'success');
    } catch (e) {
        showToast(t('toasts.velocity.midiParseError', { error: e.message }), 'error');
    }
}

function injectGradientIntoMidi() {
    if (!parsedMidiData || !detectedGradVels.length) return;
    const result = gradResult();
    injectedMidiBytes = injectGradient(
        loadedMidiBytes, parsedMidiData.noteOns, detectedGradVels, result
    );
    injectedGradient = { result: result.map(g => ({ velocity: g.velocity })), palette: editor.palette.map(c => ({ r: c.r, g: c.g, b: c.b })) };
    showToast(t('toasts.velocity.gradientInjected'), 'success');
    sendGradient();
}

async function exportMidi() {
    if (!injectedMidiBytes) return;
    const defaultName = `Aerolux ${gradResult().map(g => g.velocity).join(' ')}.mid`;
    const path = await save({ defaultPath: defaultName, filters: [{ name: 'MIDI', extensions: ['mid'] }] });
    if (!path) return;
    await writeFile(path, injectedMidiBytes);
    if (injectedGradient) trackGradientExport('midi', injectedGradient.result, injectedGradient.palette);
    showToast(t('toasts.velocity.midiExported'), 'success');
    playSound('exportSuccess');
}

function clearMidi() {
    injectedGradient = null;
    loadedMidiBytes = null; parsedMidiData = null;
    detectedGradVels = []; injectedMidiBytes = null;
    fileStatus = null;
    showGradPreview = false; showPadPreview = false;
    showToast(t('toasts.velocity.fileCleared'), 'info', 1500);
}

onMount(listDevices);
onDestroy(() => { if (animating) stopAnim(); });
</script>

<div class="al-card" id="midi-panel">
    <div class="al-card-header">
        <h3 class="al-card-title">{t('velocity.launchpadPreview')}</h3>
        <StatusPill state={midiStatus.state} text={midiStatus.labelKey ? t(midiStatus.labelKey) : midiStatus.text} />
    </div>

    <div class="al-midi-controls">
        <button class="al-btn" onclick={listDevices}>{t('velocity.refresh')}</button>
        <select class="al-select" style="flex:1"
            bind:value={selectedDevice} disabled={!devices.length}>
            {#if !devices.length}
                <option value="">{t('velocity.noMidiDevices')}</option>
            {:else}
                {#each devices as d}
                    <option value={d}>{d}</option>
                {/each}
            {/if}
        </select>
        <button class="al-btn al-btn-blue" onclick={connect}
            disabled={!devices.length}>
            {connected ? t('velocity.reconnect') : t('velocity.connect')}
        </button>
        <button class="al-btn" onclick={sendGradient} disabled={!connected}>{t('velocity.send')}</button>
        <button class="al-btn" onclick={clearPads}    disabled={!connected}>{t('velocity.clear')}</button>
    </div>

    <div style="margin-top:12px;border-top:1px solid var(--color-border);padding-top:12px">
        <p class="al-label" style="margin-bottom:8px">{t('velocity.abletonInjection')}</p>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px">
            <button class="al-btn" onclick={loadMidiFile}>⬆ {t('velocity.loadMid')}</button>
            <button class="al-btn al-btn-blue" onclick={injectGradientIntoMidi}
                disabled={!parsedMidiData}>{t('velocity.injectGradient')}</button>
            <button class="al-btn al-btn-green" onclick={exportMidi}
                disabled={!injectedMidiBytes}>⬇ {t('velocity.exportMid')}</button>
            {#if parsedMidiData}
                <button class="al-btn" onclick={clearMidi}>✕ {t('velocity.clear')}</button>
            {/if}
        </div>
        <p class="al-hint-text">{fileStatus ?? t('velocity.midiNoFile')}</p>

        {#if showGradPreview && detectedGradVels.length}
            <p class="al-label" style="margin-top:8px;margin-bottom:4px">{t('velocity.detectedGradient')}</p>
            <div style="height:20px;border-radius:var(--radius-sm);overflow:hidden;display:flex;border:1px solid var(--color-border)">
                {#each detectedGradVels as vel}
                    {@const c = editor.palette[vel] ?? editor.palette[0]}
                    <div style="flex:1;background:{toHex(c.r,c.g,c.b)}"
                         title={t('velocity.paletteIndex', { index: vel })}></div>
                {/each}
            </div>
        {/if}
    </div>

    <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px">
        {#if !animating}
            <button class="al-btn al-btn-blue" onclick={startAnim}
                disabled={!connected}>▶ {t('velocity.playOnLaunchpad')}</button>
        {:else}
            <button class="al-btn" onclick={stopAnim}>■ {t('velocity.stop')}</button>
        {/if}

        <div class="al-sort-tabs">
            {#each [{v:'ms',l:t('velocity.manual')},{v:'bpm',l:'BPM'}] as m}
                <button class="al-stab {lpSpeedMode===m.v?'active':''}"
                    onclick={() => { lpSpeedMode=m.v; if(animating){stopAnim();startAnim();} }}
                >{m.l}</button>
            {/each}
        </div>

        {#if lpSpeedMode === 'ms'}
            <span class="al-label" style="margin:0">{t('velocity.speed')}</span>
            <input type="range" min="50" max="800" step="50" bind:value={animSpeed}
                style="width:80px"
                oninput={() => { if(animating){stopAnim();startAnim();} }} />
            <span class="al-val">{animSpeed}ms</span>
        {:else}
            <input type="number" class="al-num-input al-input--w-xs"
                min="20" max="300" bind:value={lpBpm}
                oninput={() => { if(animating){stopAnim();startAnim();} }} />
            <span class="al-dim">BPM</span>
            <select class="al-select" style="width:90px" bind:value={lpSubdiv}
                onchange={() => { if(animating){stopAnim();startAnim();} }}>
                <option value={4}>{t('velocity.oneBar')}</option>
                <option value={2}>{t('velocity.halfNote')}</option>
                <option value={1}>{t('velocity.quarterNote')}</option>
                <option value={0.5}>{t('velocity.eighthNote')}</option>
            </select>
            <button class="al-btn al-btn-sm" onclick={tapTempo}>{t('velocity.tap')}</button>
            <span class="al-val">{bpmToMs}ms</span>
        {/if}
    </div>
</div>