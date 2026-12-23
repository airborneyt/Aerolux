<!-- src/components/ambience/GenerativePanel.svelte -->
<script>
import { onMount } from 'svelte';
import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import VirtualLP from '../shared/VirtualLP.svelte';
import { showToast } from '../../lib/aerolux/toast.js';
import {
    generative, ambienceUi, act, refreshGenerative, generateCandidate,
    rejectCandidate, generatedPreview, addGeneratedLayer,
} from '../../stores/ambience.svelte.js';
import { rgb63ToHex, hexToRgb63 } from '../../lib/aerolux/ambience/ambienceColour.js';
import { t } from '../../stores/locale.svelte.js';

const GENERATORS = ['waves', 'sweeps', 'pulsing', 'flow', 'convergence', 'distribution'];
const BLENDS = ['add', 'normal', 'screen', 'max', 'multiply'];
const SYMMETRIES = ['none', 'mirror_x', 'mirror_y', 'quad'];
const DISTRIBUTIONS = ['grid', 'ring', 'scatter'];
const TRANSITIONS = ['cycle', 'pulse', 'static'];
const NUM_FIELDS = [
    ['speed', 'ambience.gen.field.speed', 0.05], ['frequency', 'ambience.gen.field.frequency', 0.1],
    ['intensity', 'ambience.gen.field.intensity', 0.05], ['scale', 'ambience.gen.field.scale', 0.05],
    ['direction_deg', 'ambience.gen.field.direction', 5], ['anchors', 'ambience.gen.field.anchors', 1],
    ['phase', 'ambience.gen.field.phase', 0.05], ['movement_amount', 'ambience.gen.field.movement', 0.05],
    ['movement_direction', 'ambience.gen.field.moveDirection', 0.05], ['symmetry_amount', 'ambience.gen.field.symmetryAmount', 0.05],
    ['repetition', 'ambience.gen.field.repetition', 1], ['sync_amount', 'ambience.gen.field.beatSync', 0.05],
    ['colour_speed', 'ambience.gen.field.colourSpeed', 0.05], ['opacity', 'ambience.gen.field.opacity', 0.05],
];

let draft = $state(null);
let draftSource = null;
let previewPads = $state(new Map());
let playing = $state(false);
let playTimer = null;
let playStart = 0;
let seedNum = $state(1);
let maxLayers = $state(3);
let maxSpeed = $state(1.2);
let syncMode = $state('auto');

onMount(async () => {
    try {
        await refreshGenerative();
    } catch (e) {
        console.warn('Generative status unavailable:', e);
    }
    return () => stopPlay();
});

$effect(() => {
    const c = generative.candidate;
    if (c && c !== draftSource) {
        draftSource = c;
        draft = JSON.parse(JSON.stringify(c));
        renderPreview(1.5);
    }
});

async function renderPreview(elapsed) {
    if (!draft) return;
    try {
        const res = await generatedPreview(JSON.stringify(draft), elapsed);
        previewPads = new Map(res.pads.map(p => [p.pad, p.rgb]));
    } catch (e) {
        ambienceUi.error = String(e);
    }
}

function stopPlay() {
    playing = false;
    if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
    }
}

function togglePlay() {
    if (playing) {
        stopPlay();
        return;
    }
    playing = true;
    playStart = performance.now();
    renderPreview(0);
    playTimer = setInterval(() => renderPreview((performance.now() - playStart) / 1000), 120);
}

function doGenerate(seed) {
    seedNum = seed;
    act(() => generateCandidate({ seed, maxLayers, maxSpeed, syncMode }));
}

function doReject() {
    stopPlay();
    draft = null;
    draftSource = null;
    previewPads = new Map();
    act(() => rejectCandidate(), t('toasts.ambience.candidateRejected'));
}

function addToStage() {
    if (!draft) return;
    act(() => addGeneratedLayer(JSON.stringify(draft)), t('toasts.ambience.generatedLayerAdded'));
}

async function saveEffect() {
    if (!draft) return;
    try {
        const path = await save({
            defaultPath: 'generated.ambience-generated.json',
            filters: [{ name: t('ambience.gen.generatedEffect'), extensions: ['json'] }],
        });
        if (!path) return;
        await writeTextFile(path, JSON.stringify(draft, null, 2));
        showToast(t('toasts.ambience.generatedEffectSaved'), 'success', 1800);
    } catch (e) {
        ambienceUi.error = String(e);
    }
}
</script>

<div class="gen-panel">
    <p class="hint">
        {t('ambience.gen.hint')}
    </p>

    <h3 class="group">{t('ambience.gen.constraints')}</h3>
    <div class="constraints">
        <label>{t('ambience.gen.seed')} <input type="number" bind:value={seedNum} /></label>
        <label>{t('ambience.gen.layers')}
            <select class="al-select" bind:value={maxLayers}>
                <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
            </select>
        </label>
        <label>{t('ambience.gen.maxSpeed')} <input type="number" step="0.1" min="0.1" max="3" bind:value={maxSpeed} /></label>
        <label>{t('ambience.gen.sync')}
            <select class="al-select" bind:value={syncMode}>
                <option value="free">{t('ambience.gen.syncFree')}</option><option value="beat">{t('ambience.gen.syncBeat')}</option><option value="auto">{t('ambience.gen.syncAuto')}</option>
            </select>
        </label>
    </div>
    <div class="row">
        <button class="al-btn al-btn-sm" disabled={generative.generating || ambienceUi.busy} onclick={() => doGenerate(seedNum)}>
            {generative.generating ? t('ambience.gen.generating') : draft ? t('ambience.gen.generateNew') : t('ambience.gen.generate')}
        </button>
        <button class="al-btn al-btn-sm al-btn-ghost" disabled={generative.generating || ambienceUi.busy} onclick={() => doGenerate(seedNum + 1)}>{t('ambience.gen.regenerate')}</button>
        <button class="al-btn al-btn-sm al-btn-ghost" disabled={!draft} onclick={doReject}>{t('ambience.gen.reject')}</button>
    </div>

    {#if draft}
        <h3 class="group">{t('ambience.gen.preview', { name: draft.name })}</h3>
        <div class="preview-box">
            <VirtualLP sysexColors={previewPads} size={180} interactive={false} progmenu={false} />
        </div>
        <div class="row">
            <button class="al-btn al-btn-sm al-btn-ghost" onclick={() => renderPreview(1.5)}>{t('ambience.gen.frame')}</button>
            <button class="al-btn al-btn-sm al-btn-ghost" aria-pressed={playing} onclick={togglePlay}>{playing ? t('ambience.gen.pause') : t('ambience.gen.playPreview')}</button>
        </div>

        <h3 class="group">{t('ambience.gen.editPrimitives')}</h3>
        {#each draft.layers as layer, li (li)}
            <div class="layer-card">
                <div class="layer-head">
                    <span>{t('ambience.gen.layer', { index: li + 1 })}</span>
                    <select class="al-select" bind:value={layer.generator} aria-label={t('ambience.gen.layerGenerator', { index: li + 1 })}>
                        {#each GENERATORS as g (g)}<option value={g}>{t(`ambience.gen.generator.${g}`)}</option>{/each}
                    </select>
                </div>
                <div class="layer-selects">
                    <label>{t('ambience.gen.blend')}
                        <select class="al-select" bind:value={layer.blend}>
                            {#each BLENDS as b (b)}<option value={b}>{t(`ambience.blend.${b}`)}</option>{/each}
                        </select>
                    </label>
                    <label>{t('ambience.gen.symmetry')}
                        <select class="al-select" bind:value={layer.symmetry}>
                            {#each SYMMETRIES as sym (sym)}<option value={sym}>{t(`ambience.gen.symmetry.${sym}`)}</option>{/each}
                        </select>
                    </label>
                    <label>{t('ambience.gen.distribution')}
                        <select class="al-select" bind:value={layer.distribution}>
                            {#each DISTRIBUTIONS as d (d)}<option value={d}>{t(`ambience.gen.distribution.${d}`)}</option>{/each}
                        </select>
                    </label>
                    <label>{t('ambience.gen.colourMoves')}
                        <select class="al-select" bind:value={layer.colour_transition}>
                            {#each TRANSITIONS as tr (tr)}<option value={tr}>{t(`ambience.gen.transition.${tr}`)}</option>{/each}
                        </select>
                    </label>
                    <label class="invert">
                        <input type="checkbox" bind:checked={layer.invert} /> {t('ambience.gen.diverge')}
                    </label>
                </div>
                <div class="nums">
                    {#each NUM_FIELDS as [key, labelKey, step] (key)}
                        <label>{t(labelKey)} <input type="number" {step} bind:value={layer[key]} /></label>
                    {/each}
                </div>
                <div class="colours">
                    {#each [['colour_a', 'A'], ['colour_b', 'B'], ['colour_c', 'C']] as [key, label] (key)}
                        <label>{label}
                            <input
                                type="color"
                                value={rgb63ToHex(layer[key])}
                                onchange={e => (layer[key] = hexToRgb63(e.currentTarget.value))}
                            />
                        </label>
                    {/each}
                </div>
            </div>
        {/each}

        <div class="row">
            <button class="al-btn al-btn-sm" disabled={ambienceUi.busy} onclick={addToStage}>{t('ambience.gen.addToStage')}</button>
            <button class="al-btn al-btn-sm al-btn-ghost" onclick={saveEffect}>{t('ambience.gen.saveEffect')}</button>
        </div>
        <p class="caption">{t('ambience.gen.captionAddStage')}</p>
    {:else if generative.generating}
        <p class="caption">{t('ambience.gen.generatingCaption')}</p>
    {:else}
        <p class="caption">{t('ambience.gen.noCandidate')}</p>
    {/if}
</div>

<style>
.gen-panel { display: flex; flex-direction: column; gap: var(--space-2); }
.group { margin-top: var(--space-1); font-size: var(--font-size-2xs); font-weight: var(--font-weight-semibold); letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-text-dim); }
.row { display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; }
.row .al-btn { height: 30px; font-size: var(--font-size-xs); }
.constraints { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-1) var(--space-3); }
.constraints label, .layer-selects label { display: flex; flex-direction: column; gap: 2px; font-size: var(--font-size-2xs); color: var(--color-text-secondary); }
.constraints input, .nums input {
    height: 26px; font-size: var(--font-size-xs); color: var(--color-text);
    background: var(--color-surface-0); border: 1px solid var(--color-border-input);
    border-radius: var(--radius-sm); padding: 0 var(--space-1); font-variant-numeric: tabular-nums; width: 100%;
}
.al-select { height: 26px; font-size: var(--font-size-xs); width: 100%; }
.preview-box { display: flex; justify-content: center; padding: var(--space-2); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-0); }
.layer-card { border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-0); padding: var(--space-2); display: flex; flex-direction: column; gap: var(--space-2); }
.layer-head { display: flex; align-items: center; gap: var(--space-2); font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); }
.layer-head .al-select { flex: 1; }
.layer-selects { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-1) var(--space-2); }
.layer-selects .invert { flex-direction: row; align-items: center; gap: var(--space-1); font-size: var(--font-size-xs); }
.invert input { accent-color: var(--color-accent); }
.nums { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-1); }
.nums label { display: flex; flex-direction: column; gap: 2px; font-size: var(--font-size-2xs); color: var(--color-text-secondary); }
.colours { display: flex; gap: var(--space-3); }
.colours label { display: inline-flex; align-items: center; gap: var(--space-1); font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.colours input[type='color'] { width: 36px; height: 24px; padding: 0; border: 1px solid var(--var-border, var(--color-border)); border-radius: var(--radius-sm); background: transparent; cursor: pointer; }
.caption { font-size: var(--font-size-2xs); color: var(--color-text-secondary); line-height: 1.5; }
.hint { font-size: var(--font-size-xs); color: var(--color-text-secondary); line-height: var(--line-height-loose); }
.al-select:focus-visible, .al-btn:focus-visible, input:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
