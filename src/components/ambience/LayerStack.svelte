<!-- src/components/ambience/LayerStack.svelte -->
<script>
import { onMount } from 'svelte';
import { save, open } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { showToast } from '../../lib/aerolux/toast.js';
import {
    ambience, ambienceUi, act, addLayer, duplicateLayer, removeLayer, moveLayer, setLayer,
    sceneText, loadSceneText, listScenes, loadStarter,
} from '../../stores/ambience.svelte.js';
import { t, formatNumber, formatPercent, formatList } from '../../stores/locale.svelte.js';

const LAYER_LIMIT = 4;
const atLimit = $derived(ambience.layers.length >= LAYER_LIMIT);
const audioModes = $derived(ambience.modes.filter(m => m.kind === 'audio'));
const generativeModes = $derived(ambience.modes.filter(m => m.kind !== 'audio'));

let starters = $state([]);
let starterChoice = $state('');
const selectedStarter = $derived(starters.find(s => s.id === starterChoice) ?? null);

const displayLayers = $derived([...ambience.layers].reverse());

onMount(async () => {
    try {
        starters = await listScenes();
        starterChoice = starters[0]?.id ?? '';
    } catch (e) {
        console.warn('Ambience starter scenes unavailable:', e);
    }
});

async function loadStarterScene() {
    if (!starterChoice) return;
    if (ambience.layers.length && !window.confirm(t('ambience.scene.replaceConfirm'))) return;
    const scene = starters.find(s => s.id === starterChoice);
    act(async () => {
        const report = await loadStarter(starterChoice);
        const notes = [];
        if (report.skipped_layers.length) notes.push(t('ambience.scene.skippedLayersMissingMode', { count: report.skipped_layers.length }));
        if (report.rejected.length) notes.push(t('ambience.scene.rejectedSettingsDefaults', { count: report.rejected.length }));
        if (notes.length) showToast(t('ambience.scene.loadedWithNotes', { notes: formatList(notes) }), 'warning', 5000);
        else showToast(t('toasts.ambience.sceneNamedLoaded', { name: scene ? sceneLabel(scene) : t('ambience.scene.title') }), 'success', 1800);
    });
}

async function saveScene() {
    try {
        const text = await sceneText();
        const path = await save({
            defaultPath: 'scene.ambience.json',
            filters: [{ name: t('ambience.scene.sceneFilter'), extensions: ['json'] }],
        });
        if (!path) return;
        await writeTextFile(path, text);
        showToast(t('toasts.ambience.sceneSaved'), 'success', 1800);
    } catch (e) {
        ambienceUi.error = String(e);
    }
}

async function openScene() {
    try {
        const picked = await open({ multiple: false, filters: [{ name: t('ambience.scene.sceneFilter'), extensions: ['json'] }] });
        const path = Array.isArray(picked) ? picked[0] : picked;
        if (!path) return;
        if (ambience.layers.length && !window.confirm(t('ambience.scene.replaceConfirm'))) return;
        const report = await loadSceneText(await readTextFile(path));
        const notes = [];
        if (report.skipped_layers.length) notes.push(t('ambience.scene.skippedLayersBuild', { count: report.skipped_layers.length }));
        if (report.rejected.length) notes.push(t('ambience.scene.rejectedSettingsRange', { count: report.rejected.length }));
        if (report.ignored.length) notes.push(t('ambience.scene.ignoredSettingsNewer', { count: report.ignored.length }));
        if (notes.length) showToast(t('ambience.scene.loadedWithNotes', { notes: formatList(notes) }), 'warning', 6000);
        else showToast(t('toasts.ambience.sceneLoaded'), 'success', 1800);
    } catch (e) {
        ambienceUi.error = String(e);
    }
}

function modeOf(layer) {
    return ambience.modes.find(m => m.id === layer.mode) ?? null;
}

function catalogueText(key, fallback) {
    const value = t(key);
    return value === key ? fallback : value;
}
function modeLabel(mode) {
    return mode ? catalogueText(`ambience.catalog.mode.${mode.id}`, mode.label) : '';
}
function sceneLabel(scene) {
    return scene ? catalogueText(`ambience.catalog.scene.${scene.id}.label`, scene.label) : '';
}
function sceneDescription(scene) {
    return scene ? catalogueText(`ambience.catalog.scene.${scene.id}.description`, scene.description ?? '') : '';
}

const BLEND_KEYS = { normal: 'ambience.blend.normal', add: 'ambience.blend.add', multiply: 'ambience.blend.multiply', screen: 'ambience.blend.screen', max: 'ambience.blend.max' };
function blendLabel(layer) {
    const blendKey = BLEND_KEYS[layer.blend];
    const blend = blendKey ? t(blendKey) : layer.blend;
    return t('ambience.scene.blendMeta', { blend, opacity: formatPercent(layer.opacity) });
}

function addMode(mode) {
    act(() => addLayer(mode.id));
}
</script>

<section class="scene al-pane" aria-labelledby="layers-title">
    <header class="al-pane-head">
        <h2 id="layers-title" class="al-pane-title">{t('ambience.scene.title')}</h2>
        <div class="scene-tools">
            <span class="al-pane-meta">{t('ambience.scene.layerCount', { count: formatNumber(ambience.layers.length), limit: formatNumber(LAYER_LIMIT) })}</span>
            <button class="al-btn al-btn-sm al-btn-ghost" onclick={openScene} disabled={ambienceUi.busy}>{t('common.open')}</button>
            <button class="al-btn al-btn-sm al-btn-ghost" onclick={saveScene} disabled={ambienceUi.busy}>{t('common.save')}</button>
        </div>
    </header>

    <div class="al-pane-body scene-body">
        {#if starters.length}
            <div class="starter">
                <label class="eyebrow" for="starter-choice">{t('ambience.scene.startFrom')}</label>
                <div class="starter-row">
                    <select id="starter-choice" class="al-select" bind:value={starterChoice} disabled={ambienceUi.busy}>
                        {#each starters as s}<option value={s.id}>{sceneLabel(s)}</option>{/each}
                    </select>
                    <button class="al-btn al-btn-sm" onclick={loadStarterScene} disabled={!starterChoice || ambienceUi.busy}>{t('ambience.action.load')}</button>
                </div>
                {#if selectedStarter?.description}
                    <p class="starter-desc">{sceneDescription(selectedStarter)}</p>
                {/if}
            </div>
        {/if}

        <div class="layers-block">
            <div class="block-head">
                <span class="eyebrow">{t('ambience.scene.layerStack')}</span>
                <span class="order-note">{t('ambience.scene.topFirst')}</span>
            </div>

            {#if !ambience.layers.length}
                <p class="empty">{t('ambience.scene.noLayers')}</p>
            {:else}
                <ol class="stack" aria-label={t('ambience.scene.layersTopFirstLabel')}>
                    {#each displayLayers as layer, row (layer.id)}
                        {@const i = ambience.layers.length - 1 - row}
                        {@const selected = ambience.selectedLayer === layer.id}
                        {@const isTop = i === ambience.layers.length - 1}
                        {@const isBase = i === 0}
                        {@const mode = modeOf(layer)}
                        {@const isAudio = mode?.kind === 'audio'}
                        <li class="layer {selected ? 'selected' : ''} {layer.enabled ? '' : 'off'}">
                            <span class="layer-index" title={t('ambience.scene.positionFromTop')} aria-hidden="true">{row + 1}</span>
                            <button
                                class="layer-main"
                                aria-pressed={selected}
                                onclick={() => (ambience.selectedLayer = layer.id)}
                            >
                                <span class="layer-title-row">
                                    <span class="layer-name">{layer.label}</span>
                                    {#if !layer.enabled}<span class="mini-tag">{t('ambience.scene.tagOff')}</span>{/if}
                                    {#if isTop}<span class="mini-tag top">{t('ambience.scene.tagTop')}</span>{/if}
                                    {#if isBase}<span class="mini-tag base">{t('ambience.scene.tagBase')}</span>{/if}
                                </span>
                                <span class="layer-meta">
                                    <span class={isAudio ? 'kind-dot audio' : 'kind-dot'} aria-hidden="true"></span>
                                    {mode ? modeLabel(mode) : layer.mode} · {blendLabel(layer)}
                                </span>
                                {#if layer.error}<span class="layer-error" role="status">{layer.error}</span>{/if}
                            </button>
                            <div class="layer-tools">
                                <label class="enable" title={layer.enabled ? t('ambience.scene.hideLayer') : t('ambience.scene.showLayer')}>
                                    <input
                                        type="checkbox"
                                        checked={layer.enabled}
                                        aria-label={t('ambience.scene.showLabel', { name: layer.label })}
                                        onchange={e => act(() => setLayer(layer.id, 'enabled', e.currentTarget.checked))}
                                    />
                                </label>
                                <button class="al-icon-btn" aria-label={t('ambience.scene.moveUp', { name: layer.label })} title={t('ambience.scene.moveTowardTop')}
                                    disabled={isTop || ambienceUi.busy}
                                    onclick={() => act(() => moveLayer(layer.id, i + 1))}>↑</button>
                                <button class="al-icon-btn" aria-label={t('ambience.scene.moveDown', { name: layer.label })} title={t('ambience.scene.moveTowardBase')}
                                    disabled={isBase || ambienceUi.busy}
                                    onclick={() => act(() => moveLayer(layer.id, i - 1))}>↓</button>
                                <button class="al-icon-btn" aria-label={t('ambience.scene.duplicateLabel', { name: layer.label })} title={t('common.duplicate')}
                                    disabled={atLimit || ambienceUi.busy}
                                    onclick={() => act(() => duplicateLayer(layer.id), t('toasts.ambience.layerDuplicated'))}>⧉</button>
                                <button class="al-icon-btn remove" aria-label={t('ambience.scene.removeLabel', { name: layer.label })} title={t('common.remove')}
                                    disabled={ambienceUi.busy}
                                    onclick={() => act(() => removeLayer(layer.id), t('toasts.ambience.layerRemoved'))}>×</button>
                            </div>
                        </li>
                    {/each}
                </ol>
                <div class="stack-foot" aria-hidden="true"><span>{t('ambience.scene.tagBase')}</span></div>
            {/if}
        </div>

        <div class="add-block">
            <div class="block-head">
                <span class="eyebrow">{t('ambience.scene.addLayer')}</span>
                {#if atLimit}<span class="limit-note">{t('ambience.scene.stackFull')}</span>{/if}
            </div>

            {#if audioModes.length}
                <div class="tile-group">
                    <span class="group-label">
                        <span class="group-dot audio" aria-hidden="true"></span>
                        {t('ambience.kind.audioReactive')}
                    </span>
                    <div class="tiles">
                        {#each audioModes as mode (mode.id)}
                            <button
                                class="mode-tile audio"
                                onclick={() => addMode(mode)}
                                disabled={ambienceUi.busy || atLimit}
                                title={atLimit ? t('ambience.scene.upToLayers', { limit: formatNumber(LAYER_LIMIT) }) : t('ambience.scene.addMode', { name: modeLabel(mode) })}
                            >
                                <span class="tile-art" aria-hidden="true">
                                    <svg viewBox="0 0 40 28">
                                        <path d="M2 14h4l3-9 5 19 4-13 3 6 4-9 3 6h8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
                                    </svg>
                                </span>
                                <span class="tile-name">{modeLabel(mode)}</span>
                                <span class="tile-kind">{t('ambience.kind.audioReactive')}</span>
                            </button>
                        {/each}
                    </div>
                </div>
            {/if}

            <div class="tile-group">
                <span class="group-label">
                    <span class="group-dot" aria-hidden="true"></span>
                    {t('ambience.kind.generative')}
                </span>
                <div class="tiles">
                    {#each generativeModes as mode (mode.id)}
                        <button
                            class="mode-tile"
                            onclick={() => addMode(mode)}
                            disabled={ambienceUi.busy || atLimit}
                            title={atLimit ? t('ambience.scene.upToLayers', { limit: formatNumber(LAYER_LIMIT) }) : t('ambience.scene.addMode', { name: modeLabel(mode) })}
                        >
                            <span class="tile-art" aria-hidden="true">
                                <svg viewBox="0 0 40 28">
                                    <circle cx="20" cy="14" r="4.5" fill="currentColor" opacity="0.85"/>
                                    <circle cx="20" cy="14" r="9" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.55"/>
                                    <circle cx="20" cy="14" r="12.5" fill="none" stroke="currentColor" stroke-width="1" opacity="0.28"/>
                                </svg>
                            </span>
                            <span class="tile-name">{modeLabel(mode)}</span>
                            <span class="tile-kind">{t('ambience.kind.generative')}</span>
                        </button>
                    {/each}
                </div>
            </div>
        </div>
    </div>
</section>

<style>
.scene { min-height: 0; }

.scene-tools { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
.scene-tools .al-btn { height: 24px; }
.scene-tools .al-pane-meta { margin-right: var(--space-1); }

.scene-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    padding: var(--space-4);
}

.eyebrow {
    font-size: var(--font-size-2xs);
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-text-dim);
}

.starter {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
}
.starter-row { display: flex; gap: var(--space-2); }
.starter-row .al-select { flex: 1; min-width: 0; }
.starter-desc { font-size: var(--font-size-xs); color: var(--color-text-secondary); line-height: var(--line-height-loose); }

.layers-block,
.add-block { display: flex; flex-direction: column; gap: var(--space-3); }
.block-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); }
.order-note { font-size: var(--font-size-2xs); color: var(--color-text-dim); }
.limit-note { font-size: var(--font-size-2xs); color: var(--color-warning, #e0a030); }

.empty {
    padding: var(--space-4);
    border: 1px dashed var(--color-border-bright);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    color: var(--color-text-secondary);
    text-align: center;
}

.stack { list-style: none; display: flex; flex-direction: column; gap: var(--space-2); }
.layer {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    transition:
        border-color var(--duration-fast) var(--ease-smooth),
        background var(--duration-fast) var(--ease-smooth),
        box-shadow var(--duration-fast) var(--ease-smooth);
}
.layer:hover { border-color: var(--color-border-bright); }
.layer.selected {
    border-color: var(--color-accent-border);
    background: var(--color-accent-subtle);
    box-shadow: inset 3px 0 0 var(--color-accent);
}
.layer.off .layer-name { color: var(--color-text-secondary); }
.layer.off .layer-meta { opacity: 0.65; }
.layer.selected .layer-meta { color: var(--color-text); }

.layer-index {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-1);
    font-family: 'Syne', monospace;
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
}

.layer-main {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    padding: 0;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}
.layer-title-row { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
.layer-name {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.mini-tag {
    padding: 0 5px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    font-size: var(--font-size-2xs);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-text-dim);
    flex: none;
}
.mini-tag.top { border-color: var(--color-accent-border); color: var(--color-accent-text); }
.mini-tag.base { color: var(--color-text-secondary); }
.layer-meta {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.kind-dot { width: 5px; height: 5px; border-radius: var(--radius-full); background: var(--color-text-dim); flex: none; }
.kind-dot.audio { background: var(--color-accent); box-shadow: var(--glow-accent); }
.layer-error { font-size: var(--font-size-xs); color: var(--color-danger); }

.layer-tools { display: flex; align-items: center; gap: 2px; }
@media (hover: hover) and (pointer: fine) {
    .layer-tools { opacity: 0.55; transition: opacity var(--duration-fast) var(--ease-smooth); }
    .layer:hover .layer-tools,
    .layer:focus-within .layer-tools,
    .layer.selected .layer-tools { opacity: 1; }
}
.enable { display: flex; align-items: center; padding: 0 var(--space-1) 0 var(--space-2); cursor: pointer; }
.enable input { accent-color: var(--color-accent); }
.remove:hover:not(:disabled) { color: var(--color-danger); }

.stack-foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding-right: var(--space-3);
    margin-top: calc(-1 * var(--space-1));
    font-size: var(--font-size-2xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-text-dim);
}
.stack-foot span::before {
    content: '';
    display: inline-block;
    width: 12px;
    height: 1px;
    margin-right: var(--space-2);
    vertical-align: middle;
    background: var(--color-border-bright);
}

.tile-group { display: flex; flex-direction: column; gap: var(--space-2); }
.group-label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
}
.group-dot { width: 5px; height: 5px; border-radius: var(--radius-full); background: var(--color-text-dim); }
.group-dot.audio { background: var(--color-accent); box-shadow: var(--glow-accent); }

.tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(122px, 1fr));
    gap: var(--space-2);
}
.mode-tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    min-height: 82px;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    color: var(--color-text);
    text-align: left;
    cursor: pointer;
    transition:
        border-color var(--duration-fast) var(--ease-smooth),
        background var(--duration-fast) var(--ease-smooth),
        transform var(--duration-fast) var(--ease-smooth);
}
@media (hover: hover) and (pointer: fine) {
    .mode-tile:hover:not(:disabled) {
        border-color: var(--color-border-bright);
        background: var(--color-surface-2);
        transform: translateY(-1px);
    }
    .mode-tile.audio:hover:not(:disabled) {
        border-color: var(--color-accent);
        background: var(--color-accent-subtle);
    }
}
.mode-tile:active:not(:disabled) { transform: translateY(0); }
.mode-tile:disabled { opacity: 0.4; cursor: not-allowed; }
.mode-tile.audio { border-color: var(--color-accent-border); background: var(--color-accent-subtle); }

.tile-art {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 28px;
    margin-bottom: var(--space-1);
    color: var(--color-text-dim);
}
.mode-tile.audio .tile-art { color: var(--color-accent); }
.tile-art svg { width: 100%; height: 100%; }
.tile-name { font-size: var(--font-size-sm); font-weight: var(--font-weight-medium); line-height: var(--line-height-tight); }
.tile-kind {
    font-size: var(--font-size-2xs);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-text-dim);
}
.mode-tile.audio .tile-kind { color: var(--color-accent-text); }

.al-select:focus-visible,
.mode-tile:focus-visible,
.layer-main:focus-visible,
.enable input:focus-visible,
.al-icon-btn:focus-visible,
.al-btn:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}

.al-select,
.starter-row .al-btn {
    height: 30px;
    font-size: var(--font-size-xs);
    border-radius: var(--radius-sm);
}

@media (max-width: 620px) {
    .layer { grid-template-columns: auto minmax(0, 1fr); }
    .layer-tools { grid-column: 1 / -1; justify-content: flex-end; opacity: 1; }
    .tiles { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); }
    .scene-tools .al-pane-meta { display: none; }
}
</style>
