<!-- src/components/ambience/AudioInputPanel.svelte -->
<!--
    input selection and metering for the shared audio service
-->
<script>
import { onMount } from 'svelte';
import {
    audio, refreshAudioInputs, refreshAudioStatus, startAudio, stopAudio, subscribeAudio, setInputGainDb,
} from '../../stores/audio.svelte.js';
import { t, formatNumber, formatList } from '../../stores/locale.svelte.js';

let choice = $state('');
let busy = $state(false);
let error = $state('');
let release = null;

const running = $derived(audio.status.running);
const statusText = $derived(
    running ? t('ambience.audio.listeningTo', { device: audio.status.device ?? t('ambience.audio.inputFallback') }) : t('ambience.audio.notListening')
);

$effect(() => {
    if (!audio.inputs.length) {
        choice = '';
        return;
    }
    if (!audio.inputs.some(d => d.name === choice)) {
        choice = audio.inputs.find(d => d.is_default)?.name ?? audio.inputs[0].name;
    }
});

onMount(() => {
    release = subscribeAudio();
    (async () => {
        try {
            await refreshAudioInputs();
            await refreshAudioStatus();
        } catch (e) {
            error = String(e);
        }
    })();
    return () => {
        release?.();
    };
});

async function start() {
    busy = true;
    error = '';
    try {
        await startAudio(choice || null);
    } catch (e) {
        error = String(e);
    } finally {
        busy = false;
    }
}

async function stop() {
    busy = true;
    error = '';
    try {
        await stopAudio();
    } catch (e) {
        error = String(e);
    } finally {
        busy = false;
    }
}

const elements = [
    { key: 'bass', labelKey: 'ambience.element.bass' },
    { key: 'drums', labelKey: 'ambience.element.drums' },
    { key: 'vocals', labelKey: 'ambience.element.vocals' },
    { key: 'mid', labelKey: 'ambience.element.mids' },
    { key: 'treble', labelKey: 'ambience.element.highs' },
];

const alive = $derived(running && audio.features.active);
const context = $derived.by(() => {
    const f = audio.features;
    const m = audio.measured;
    const bpm = m.tempo_bpm > 0 && m.tempo_confidence >= 0.3 ? Math.round(m.tempo_bpm) : null;
    const notes = [
        f.echo > 0.42 ? t('ambience.context.repeating') : null,
        f.transition > 0.25 ? t('ambience.context.sectionChange') : null,
        f.range > 0.6 ? t('ambience.context.building') : f.range < 0.4 ? t('ambience.context.settling') : null,
    ].filter(Boolean);
    return {
        bpm,
        pulse: f.pulse > 0.65 ? t('ambience.context.steady') : f.pulse > 0.3 ? t('ambience.context.loose') : t('ambience.context.free'),
        warmth: f.warmth > 0.62 ? t('ambience.context.warm') : f.warmth < 0.38 ? t('ambience.context.bright') : t('ambience.context.balanced'),
        density: f.density > 0.55 ? t('ambience.context.dense') : f.density < 0.2 ? t('ambience.context.sparse') : t('ambience.context.layered'),
        note: formatList(notes),
    };
});

const panPct = $derived(Math.round((audio.features.pan ?? 0.5) * 100));
const panText = $derived.by(() => {
    const p = audio.features.pan ?? 0.5;
    const w = audio.features.width ?? 0;
    const side = p < 0.42 ? 'left' : p > 0.58 ? 'right' : 'centre';
    const key = w > 0.45 && side === 'centre' ? 'ambience.pan.wideCentre' : `ambience.pan.${side}`;
    return t(key);
});
</script>

<div class="audio-panel">
    <div class="row">
        <label class="sr-only" for="audio-input">{t('ambience.audio.inputLabel')}</label>
        <select id="audio-input" class="al-select" bind:value={choice} disabled={busy || running}>
            {#each audio.inputs as d}
                <option value={d.name}>{d.is_default ? t('ambience.audio.inputDefault', { name: d.name }) : d.name}</option>
            {/each}
            {#if !audio.inputs.length}
                <option value="">{t('ambience.audio.noInputs')}</option>
            {/if}
        </select>
        {#if running}
            <button class="al-btn al-btn-sm al-btn-danger" onclick={stop} disabled={busy}>{t('ambience.action.stop')}</button>
        {:else}
            <button class="al-btn al-btn-sm al-btn-blue" onclick={start} disabled={busy || !audio.inputs.length}>{t('ambience.audio.listen')}</button>
        {/if}
    </div>

    <p class="status" aria-live="polite" title={statusText}>
        <span class="dot {running ? 'ok' : ''}" aria-hidden="true"></span>
        <span class="status-text">
            {statusText}
            {#if running && audio.status.sample_rate}{t('ambience.audio.statusSpecs', { sampleRate: formatNumber(audio.status.sample_rate), channels: formatNumber(audio.status.channels) })}{/if}
        </span>
    </p>

    <label class="gain-row">
        <span>{t('ambience.audio.inputGain')}</span>
        <input
            type="range" min="-24" max="24" step="1"
            value={audio.status.input_gain_db ?? 0}
            onchange={e => setInputGainDb(parseFloat(e.currentTarget.value)).catch(err => (error = String(err)))}
            aria-label={t('ambience.audio.inputGainDb')}
        />
        <b>{t('ambience.audio.gainValue', { value: formatNumber(audio.status.input_gain_db ?? 0) })}</b>
    </label>

    <div class="context {alive ? '' : 'waiting'}" aria-label={t('ambience.audio.whatSongDoing')}>
        <span class="ctx"><b>{alive && context.bpm ? formatNumber(context.bpm) : '—'}</b> {t('ambience.audio.bpmEst')}</span>
        <span class="ctx">{alive ? context.pulse : '—'}</span>
        <span class="ctx">{alive ? context.warmth : '—'}</span>
        <span class="ctx">{alive ? context.density : '—'}</span>
    </div>
    <p class="context-note" aria-live="polite">
        {alive ? (context.note || '\u00A0') : t('ambience.audio.waiting')}
    </p>

    <div class="spectrum" role="img" aria-label={t('ambience.audio.spectrumLabel')}>
        {#each audio.features.bands ?? [] as v, i (i)}
            <span
                class="bin"
                style="transform: scaleY({Math.max(0.04, v ?? 0)})"
            ></span>
        {/each}
    </div>

    {#if audio.status.error}<p class="err" role="alert">{audio.status.error}</p>{/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}

    <!-- Heuristic blend, not an isolated stem. -->
    <div class="elements-head" aria-hidden="true">
        <span>{t('ambience.audio.elementAccents')}</span>
        <span class="elements-est">{t('ambience.audio.estimated')}</span>
    </div>
    <div class="elements" aria-label={t('ambience.audio.elementAccentsLabel')}>
        {#each elements as el (el.key)}
            {@const value = audio.features[el.key] ?? 0}
            <div class="el">
                <span
                    class="el-track"
                    role="meter"
                    aria-label={t('ambience.audio.elementAccent', { label: t(el.labelKey) })}
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow={Math.round(value * 100)}
                >
                    <span class="el-fill {el.key}" style="transform: scaleY({Math.max(0.03, value)})"></span>
                </span>
                <span class="el-label">{t(el.labelKey)}</span>
            </div>
        {/each}
    </div>

    <div class="meters" aria-label={t('ambience.audio.levelOnset')}>
        {#each [{ key: 'level', labelKey: 'ambience.audio.level' }, { key: 'beat', labelKey: 'ambience.audio.onset' }] as m (m.key)}
            {@const pct = Math.round((audio.features[m.key] ?? 0) * 100)}
            <div class="meter">
                <span class="meter-label">{t(m.labelKey)}</span>
                <span
                    class="track"
                    role="meter"
                    aria-label={t(m.labelKey)}
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow={pct}
                >
                    <span class="fill {m.key}" style="transform: scaleX({(audio.features[m.key] ?? 0)})"></span>
                </span>
            </div>
        {/each}
    </div>

    <div class="pan" role="img" aria-label={t('ambience.audio.stereoPosition', { position: panText })}>
        <span class="pan-end">L</span>
        <span class="pan-track" aria-hidden="true">
            <span class="pan-centre"></span>
            <span class="pan-mark" style="left: {panPct}%"></span>
        </span>
        <span class="pan-end">R</span>
        <span class="pan-note">{panText}</span>
    </div>

    <p class="hint">{t('ambience.audio.hint')}</p>
</div>

<style>
.audio-panel { display: flex; flex-direction: column; gap: var(--space-2); }
.row { display: flex; gap: var(--space-2); }
.row .al-select { flex: 1; min-width: 0; }
.row .al-select,
.row .al-btn {
    height: 30px;
    font-size: var(--font-size-xs);
    border-radius: var(--radius-sm);
}

.status {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 16px;
    font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
}
.status-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gain-row { display: grid; grid-template-columns: 72px minmax(0, 1fr) 44px; align-items: center; gap: var(--space-2); font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.gain-row input[type='range'] { width: 100%; accent-color: var(--color-accent); }
.gain-row b { text-align: right; font-variant-numeric: tabular-nums; color: var(--color-text); font-size: var(--font-size-2xs); }
.dot { width: 7px; height: 7px; flex: none; border-radius: var(--radius-full); background: var(--color-text-dim); }
.dot.ok { background: var(--color-success); box-shadow: var(--glow-success); }

.context {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-1);
    min-height: 20px;
}
.ctx {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    height: 20px;
    min-width: 0;
    padding: 0 var(--space-1);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
    font-size: var(--font-size-2xs);
    letter-spacing: 0.02em;
    color: var(--color-text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.ctx b { color: var(--color-text); font-weight: var(--font-weight-semibold); font-variant-numeric: tabular-nums; }
.context.waiting .ctx { color: var(--color-text-dim); }
.context-note {
    min-height: 15px;
    font-size: var(--font-size-2xs);
    line-height: 15px;
    letter-spacing: 0.02em;
    color: var(--color-accent-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.context.waiting ~ .context-note { color: var(--color-text-dim); }

.err { font-size: var(--font-size-xs); color: var(--color-danger); }

.spectrum {
    display: flex;
    align-items: stretch;
    gap: 2px;
    height: 28px;
    padding: 2px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    overflow: hidden;
}
.bin {
    flex: 1;
    height: 100%;
    border-radius: 1px;
    background: linear-gradient(to top, var(--color-accent), var(--color-success));
    transform-origin: bottom;
    transition: transform 90ms linear;
}

.elements-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
    margin-top: var(--space-1);
    font-size: var(--font-size-2xs);
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--color-text-secondary);
}
.elements-est { color: var(--color-text-dim); letter-spacing: 0.04em; }
.elements {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--space-2);
    padding: var(--space-2) var(--space-2) var(--space-1);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
}
.el { display: flex; flex-direction: column; align-items: center; gap: var(--space-1); min-width: 0; }
.el-track {
    display: flex;
    align-items: flex-end;
    width: 100%;
    height: 44px;
    border-radius: var(--radius-sm);
    background: var(--color-surface-1);
    overflow: hidden;
}
.el-fill {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: var(--radius-sm);
    transform: scaleY(0);
    transform-origin: bottom;
    transition: transform 90ms linear;
}
.el-fill.bass { background: var(--color-accent); }
.el-fill.drums { background: var(--color-danger); }
.el-fill.vocals { background: var(--color-success); }
.el-fill.mid { background: var(--color-warning, #e0a030); }
.el-fill.treble { background: var(--color-text-secondary); }
.el-label {
    font-size: var(--font-size-2xs);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.meters { display: flex; flex-direction: column; gap: var(--space-1); }
.meter { display: grid; grid-template-columns: 46px minmax(0, 1fr); align-items: center; gap: var(--space-2); }
.meter-label { font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.track {
    height: 7px;
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
    border: 1px solid var(--color-border);
    overflow: hidden;
}
.fill {
    display: block;
    height: 100%;
    width: 100%;
    border-radius: var(--radius-full);
    background: var(--color-accent);
    transform: scaleX(0);
    transform-origin: left;
    transition: transform 90ms linear;
}
.fill.level { background: var(--color-accent); }
.fill.beat { background: var(--color-danger); }

.pan { display: flex; align-items: center; gap: var(--space-2); }
.pan-end {
    font-family: 'Syne', monospace;
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
}
.pan-track {
    position: relative;
    flex: 1;
    height: 7px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
}
.pan-centre {
    position: absolute;
    left: 50%;
    top: 1px;
    bottom: 1px;
    width: 1px;
    margin-left: -0.5px;
    background: var(--color-border-bright);
}
.pan-mark {
    position: absolute;
    top: 50%;
    width: 9px;
    height: 9px;
    border-radius: var(--radius-full);
    background: var(--color-accent);
    box-shadow: var(--glow-accent);
    transform: translate(-50%, -50%);
    transition: left 90ms linear;
}
.pan-note {
    min-width: 68px;
    font-size: var(--font-size-2xs);
    color: var(--color-text-secondary);
    text-align: right;
    white-space: nowrap;
}

.hint { font-size: var(--font-size-xs); color: var(--color-text-secondary); line-height: var(--line-height-loose); }

.sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
.al-select:focus-visible, .al-btn:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
