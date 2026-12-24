<!-- src/components/studio/TransportBar.svelte -->
<script>
import {
    kinetic, play, pause, stopAndRewind, seekTo, nudgePlayhead,
    setBpm, setTimeDiv, setTotalDuration, setLoop,
} from '../../stores/kinetic.svelte.js';
import { hapticTick, hapticConfirm } from '../../lib/aerolux/haptics.js';
import { sendTransportUpdate } from '../../stores/bridge.svelte.js';
import { t } from '../../stores/locale.svelte.js';

function syncTransport() {
    sendTransportUpdate(kinetic.transport).catch(() => {});
}

function togglePlay() {
    hapticTick();
    const next = !kinetic.transport.playing;
    next ? play() : pause();
    syncTransport();
}

function formatTick(t) {
    return Math.round(t).toString().padStart(4, '0');
}

function onScrub(e) {
    seekTo(parseFloat(e.target.value));
}

function onScrubCommit() { syncTransport(); }

const TAP_MAX_SAMPLES = 4;
const TAP_RESET_GAP_MS = 3000;
let tapTimes = $state([]);

function tapTempo() {
    const now = performance.now();
    const last = tapTimes[tapTimes.length - 1];
    const fresh = last != null && (now - last) > TAP_RESET_GAP_MS;
    tapTimes = (fresh ? [] : tapTimes).concat(now).slice(-TAP_MAX_SAMPLES);
    if (tapTimes.length < 2) return; // need at least one interval
    const intervals = [];
    for (let i = 1; i < tapTimes.length; i++) intervals.push(tapTimes[i] - tapTimes[i - 1]);
    const avgMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    setBpm(Math.round(60000 / avgMs));
    syncTransport();
}
</script>

<div class="tb-wrap">
    <div class="tb-controls" role="group" aria-label={t('studio.transport.aria')}>
        <button class="al-btn al-btn-ghost al-btn-sm tb-control" aria-label={t('studio.transport.backBeat')} onclick={() => { nudgePlayhead(-kinetic.transport.timeDiv); syncTransport(); }} title={t('studio.transport.backBeat')}>
            <svg class="tb-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M14.5 5.5 8 10l6.5 4.5v-9Z"/><path d="M6 5.5v9"/></svg>
        </button>
        <button class="al-btn al-btn-ghost al-btn-sm tb-control" aria-label={t('studio.transport.stopRewind')} onclick={() => { stopAndRewind(); syncTransport(); }} title={t('studio.transport.stopRewind')}>
            <svg class="tb-icon" viewBox="0 0 20 20" aria-hidden="true"><rect x="6.5" y="6.5" width="7" height="7" rx="1"/></svg>
        </button>
        <button class="al-btn al-btn-ghost al-btn-sm tb-control tb-play" aria-label={kinetic.transport.playing ? t('studio.transport.pause') : t('studio.transport.play')} onclick={togglePlay} title={kinetic.transport.playing ? t('studio.transport.pauseTitle') : t('studio.transport.playTitle')}>
            {#if kinetic.transport.playing}
                <svg class="tb-icon tb-icon-fill" viewBox="0 0 20 20" aria-hidden="true"><rect x="6" y="5" width="3" height="10" rx="1"/><rect x="11" y="5" width="3" height="10" rx="1"/></svg>
            {:else}
                <svg class="tb-icon tb-icon-fill" viewBox="0 0 20 20" aria-hidden="true"><path d="M7 5.2v9.6L15.5 10 7 5.2Z"/></svg>
            {/if}
        </button>
        <button class="al-btn al-btn-ghost al-btn-sm tb-control" aria-label={t('studio.transport.forwardBeat')} onclick={() => { nudgePlayhead(kinetic.transport.timeDiv); syncTransport(); }} title={t('studio.transport.forwardBeat')}>
            <svg class="tb-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5 12 10l-6.5 4.5v-9Z"/><path d="M14 5.5v9"/></svg>
        </button>
        <button
            class="al-btn al-btn-ghost al-btn-sm tb-control {kinetic.transport.loop ? 'tb-loop-active' : ''}"
            aria-label={kinetic.transport.loop ? t('studio.transport.disableLoop') : t('studio.transport.enableLoop')}
            aria-pressed={kinetic.transport.loop}
            onclick={() => { setLoop(!kinetic.transport.loop); syncTransport(); }}
            title={kinetic.transport.loop ? t('studio.transport.loopEnabled') : t('studio.transport.loopDisabled')}
        >
            <svg class="tb-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 8.5V7a2.5 2.5 0 0 1 2.5-2.5H15m0 0-2-2m2 2-2 2"/><path d="M16 11.5V13a2.5 2.5 0 0 1-2.5 2.5H5m0 0 2 2m-2-2 2-2"/></svg>
        </button>
    </div>

    <span class="tb-tick">{formatTick(kinetic.transport.playheadTick)}<span class="tb-tick-sep">/</span>{formatTick(kinetic.transport.totalDuration)}</span>

    <input
        type="range" class="tb-scrub"
        min="0" max={kinetic.transport.totalDuration} step="1"
        value={kinetic.transport.playheadTick}
        aria-label={t('touchbar.playhead')}
        title={t('studio.transport.scrubTitle')}
        oninput={onScrub}
        onchange={onScrubCommit}
    />

    <div class="tb-settings">
        <button class="al-btn al-btn-sm tb-tap" onclick={tapTempo} title={t('studio.transport.tapTempoTitle')}>
            {t('studio.transport.tapTempo')}
        </button>
        <label class="tb-setting">
            <span class="tb-label">BPM</span>
            <input type="number" class="al-num-input tb-num" style="width:52px"
                value={kinetic.transport.bpm} min="1" max="999"
                onchange={e => {
                    const bpm = parseFloat(e.target.value);
                    setBpm(bpm);
                    syncTransport();
            }} />
        </label>
        <label class="tb-setting">
            <span class="tb-label">{t('studio.transport.ticksPerBeat')}</span>
            <input type="number" class="al-num-input tb-num" style="width:52px"
                value={kinetic.transport.timeDiv} min="1" max="960"
                onchange={e => setTimeDiv(parseFloat(e.target.value))} />
        </label>
        <label class="tb-setting">
            <span class="tb-label">{t('studio.transport.length')}</span>
            <input type="number" class="al-num-input tb-num" style="width:64px"
                value={kinetic.transport.totalDuration} min="16" step="16"
                onchange={e => setTotalDuration(parseFloat(e.target.value))} />
        </label>
    </div>
</div>

<style>
.tb-wrap {
    display:     flex;
    align-items: center;
    gap:         var(--space-3);
    min-height:  52px;
    padding:     var(--space-2) var(--space-2);
    background:  transparent;
}

.tb-controls {
    display:       flex;
    align-items:   center;
    gap:           2px;
    flex-shrink:   0;
    padding:       2px;
    border:        1px solid var(--color-border);
    border-radius: var(--radius-md);
    background:    var(--color-surface-0);
    box-shadow:    inset 0 1px 2px rgba(0,0,0,0.12);
}

.tb-control {
    display:         grid;
    place-items:     center;
    width:           28px;
    height:          28px;
    min-height:      28px;
    padding:         0;
    border-radius:   var(--radius-sm);
    color:           var(--color-text-secondary);
}
.tb-control:hover:not(:disabled) { color: var(--color-text); }
.tb-icon { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.tb-icon-fill { fill: currentColor; stroke: none; }
.tb-play { color: var(--color-text); }
.tb-play:hover:not(:disabled) { background: var(--color-surface-2); box-shadow: var(--shadow-btn); }
.tb-loop-active { background: var(--color-accent-subtle); color: var(--color-accent-text); box-shadow: inset 0 0 0 1px var(--color-accent-border); }

.tb-tick {
    display:              inline-flex;
    align-items:          center;
    gap:                  4px;
    flex-shrink:          0;
    min-width:            96px;
    justify-content:      center;
    font-size:            var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    color:                var(--color-text-secondary);
}
.tb-tick-sep { color: var(--color-text-dim); }

.tb-scrub { flex: 1; min-width: 80px; }

.tb-settings { display: flex; align-items: center; gap: var(--space-3); flex-shrink: 0; }
.tb-tap { min-width: 76px; color: var(--color-text-secondary); }
.tb-setting { display: flex; align-items: center; gap: 6px; }
.tb-label {
    font-size:      var(--font-size-2xs);
    font-weight:    var(--font-weight-semibold);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color:          var(--color-text-dim);
    white-space:    nowrap;
}
.tb-num { height: 28px; font-variant-numeric: tabular-nums; }

@media (max-width: 1180px) {
    .tb-setting .tb-label { display: none; }
    .tb-settings { gap: var(--space-2); }
}
@media (max-width: 900px) {
    .tb-tap { display: none; }
    .tb-tick { min-width: 78px; }
}
</style>
