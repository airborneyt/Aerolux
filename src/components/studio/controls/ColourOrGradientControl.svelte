<!-- src/components/studio/controls/ColourOrGradientControl.svelte -->
<!-- value: {mode:'palette',index} | {mode:'gradient',gradientId,cycleMode,cycleTicks}. perTrigger restarts pad cycle on fire; linked renders only while lit, so a brief tap shows a partial cycle -->
<script>
import { onMount } from 'svelte';
import { editor } from '../../../stores/velocity.svelte.js';
import { toHex } from '../../../lib/aerolux/velocity/palette.js';
import { availableGradients, registerGradient } from '../../../stores/kinetic.svelte.js';
import { loadPresets } from '../../../lib/aerolux/velocity/presets.js';
import { t } from '../../../stores/locale.svelte.js';

let {
    label    = '',
    ariaLabel = '',
    value    = { mode: 'palette', index: 1 },
    hint     = '',
    onchange = () => {},
} = $props();

const mode = $derived(value?.mode ?? 'palette');

function setMode(m) {
    if (m === mode) return;
    if (m === 'palette') {
        onchange({ mode: 'palette', index: value?.index ?? 1 });
    } else {
        onchange({
            mode: 'gradient',
            gradientId: value?.gradientId ?? 'current',
            cycleMode: value?.cycleMode ?? 'synced',
            cycleTicks: value?.cycleTicks ?? 96,
            holdMode: value?.holdMode ?? 'linked',
        });
    }
}

// palette mode: 16x8 grid
function indexAt(col, rfb) {
    return Math.floor(col / 4) * 32 + rfb * 4 + (col % 4);
}
const paletteGrid = $derived.by(() => {
    const grid = [];
    for (let cssRow = 0; cssRow < 8; cssRow++) {
        const row = [];
        for (let col = 0; col < 16; col++) {
            const idx = indexAt(col, 7 - cssRow);
            const c   = editor.palette[idx];
            row.push({ idx, hex: c ? toHex(c.r, c.g, c.b) : '#000' });
        }
        grid.push(row);
    }
    return grid;
});
const selectedHex = $derived.by(() => {
    if (mode !== 'palette') return '#000';
    const c = editor.palette[value?.index ?? 1];
    return c ? toHex(c.r, c.g, c.b) : '#000';
});
function pickPaletteIndex(idx) {
    if (idx === 0) return;
    onchange({ mode: 'palette', index: idx });
}

// gradient mode
let localPresets = $state([]);

function registerPresetGradient(preset) {
    if (!preset?.meta?.velocities) return;
    registerGradient(preset.id, preset.meta.velocities.map((v, i) => ({ step: i, velocity: v })));
}

onMount(async () => {
    localPresets = await loadPresets();
    for (const preset of localPresets) registerPresetGradient(preset);

    if (value?.mode === 'gradient' && value.gradientId && value.gradientId !== 'current') {
        const match = localPresets.find(p => p.id === value.gradientId);
        if (match) registerPresetGradient(match);
    }
});

const gradientList = $derived.by(() => [
    { id: 'current', label: t('studio.colour.currentGradient') },
    ...localPresets.map(preset => ({ id: preset.id, label: preset.name ?? preset.id })),
]);

const selectedGradient = $derived.by(() => {
    if (mode !== 'gradient') return null;
    const gradientId = value?.gradientId ?? 'current';
    if (gradientId === 'current') return availableGradients.map.get('current');
    const preset = localPresets.find(p => p.id === gradientId);
    if (preset?.meta?.velocities) {
        return preset.meta.velocities.map((v, i) => ({ step: i, velocity: v }));
    }
    return availableGradients.map.get(gradientId);
});

function patchGradientValue(patch) {
    if (patch.gradientId && patch.gradientId !== 'current') {
        const preset = localPresets.find(p => p.id === patch.gradientId);
        if (preset) registerPresetGradient(preset);
    }
    onchange({
        mode: 'gradient',
        gradientId: value?.gradientId ?? 'current',
        cycleMode: value?.cycleMode ?? 'synced',
        cycleTicks: value?.cycleTicks ?? 96,
        holdMode: value?.holdMode ?? 'linked',
        ...patch,
    });
}

const cycleMode = $derived(value?.cycleMode ?? 'synced');
const holdMode  = $derived(value?.holdMode ?? 'linked');
</script>

<div class="cog-wrap">
    <div class="cog-header">
        {#if label}<p class="al-label" style="margin:0">{label}</p>{/if}
        <div class="cog-mode-toggle">
            <button class="al-btn al-btn-sm {mode === 'palette' ? 'al-btn-blue' : ''}" aria-pressed={mode === 'palette'} onclick={() => setMode('palette')}>
                {t('studio.colour.colour')}
            </button>
            <button class="al-btn al-btn-sm {mode === 'gradient' ? 'al-btn-blue' : ''}" aria-pressed={mode === 'gradient'} onclick={() => setMode('gradient')}>
                {t('studio.colour.gradient')}
            </button>
        </div>
    </div>

    {#if hint}<p class="al-hint-text" style="margin-bottom:6px">{hint}</p>{/if}

    {#if mode === 'palette'}
        <div class="cog-preview">
            <div class="cog-swatch" style="background:{selectedHex}"></div>
            <span class="cog-idx">#{value?.index ?? 8}</span>
        </div>
        <div class="cog-palette-grid" role="group" aria-label={t('studio.colour.paletteAria', { name: ariaLabel || label || t('studio.colour.colour') })}>
            {#each paletteGrid as row}
                {#each row as cell}
                    <button
                        class="cog-pad {cell.idx === (value?.index ?? 8) ? 'selected' : ''} {cell.idx === 0 ? 'disabled' : ''}"
                        style="background:{cell.hex}"
                        aria-label={t('studio.colour.paletteColourAria', { index: cell.idx, hex: cell.hex })}
                        aria-pressed={cell.idx === (value?.index ?? 8)}
                        onclick={() => pickPaletteIndex(cell.idx)}
                        title={t('studio.colour.indexTitle', { index: cell.idx, hex: cell.hex })}
                        disabled={cell.idx === 0}
                    ></button>
                {/each}
            {/each}
        </div>
    {:else}
        {#if selectedGradient?.length}
            <div class="cog-grad-bar">
                {#each selectedGradient as { velocity }}
                    {@const c = editor.palette[velocity] ?? editor.palette[0]}
                    <div style="flex:1;background:{toHex(c.r, c.g, c.b)}"></div>
                {/each}
            </div>
        {:else}
            <p class="al-hint-text">{t('studio.colour.noGradientData')}</p>
        {/if}

        <select class="al-select" value={value?.gradientId ?? 'current'} onchange={e => patchGradientValue({ gradientId: e.target.value })}>
            {#each gradientList as g}
                <option value={g.id}>{g.label}</option>
            {/each}
        </select>

        <div class="cog-cycle-row">
            <span class="al-dim" style="font-size:10px">{t('studio.colour.cycle')}</span>
            <div class="cog-cycle-toggle">
                <button
                    class="al-btn al-btn-sm {cycleMode === 'synced' ? 'al-btn-blue' : ''}"
                    onclick={() => patchGradientValue({ cycleMode: 'synced' })}
                    title={t('studio.colour.syncedTitle')}
                >{t('studio.colour.synced')}</button>
                <button
                    class="al-btn al-btn-sm {cycleMode === 'perTrigger' ? 'al-btn-blue' : ''}"
                    onclick={() => patchGradientValue({ cycleMode: 'perTrigger' })}
                    title={t('studio.colour.perPadTitle')}
                >{t('studio.colour.perPad')}</button>
            </div>
        </div>
        <p class="al-hint-text" style="margin-top:-2px">
            {#if cycleMode === 'synced'}
                {t('studio.colour.syncedDesc')}
            {:else}
                {t('studio.colour.perPadDesc')}
            {/if}
        </p>

        <div class="cog-pos-row">
            <span class="al-dim" style="font-size:10px;width:72px">{t('studio.colour.cycleLength')}</span>
            <input type="number" class="al-num-input" style="width:64px"
                value={value?.cycleTicks ?? 96} min="1" step="1"
                onchange={e => patchGradientValue({ cycleTicks: Math.max(1, Math.round(parseFloat(e.target.value))) })} />
            <span class="al-dim" style="font-size:10px">{t('studio.colour.ticks')}</span>
        </div>

        {#if cycleMode === 'perTrigger'}
            <div class="cog-hold-row">
                <span class="al-dim" style="font-size:10px">{t('studio.colour.whenReleased')}</span>
                <div class="cog-cycle-toggle">
                    <button
                        class="al-btn al-btn-sm {holdMode === 'linked' ? 'al-btn-blue' : ''}"
                        onclick={() => patchGradientValue({ holdMode: 'linked' })}
                        title={t('studio.colour.stopWithPadTitle')}
                    >{t('studio.colour.stopWithPad')}</button>
                    <button
                        class="al-btn al-btn-sm {holdMode === 'full' ? 'al-btn-blue' : ''}"
                        onclick={() => patchGradientValue({ holdMode: 'full' })}
                        title={t('studio.colour.playFullTitle')}
                    >{t('studio.colour.playFull')}</button>
                </div>
            </div>
            <p class="al-hint-text" style="margin-top:-2px">
                {#if holdMode === 'full'}
                    {t('studio.colour.holdFullDesc')}
                {:else}
                    {t('studio.colour.holdLinkedDesc')}
                {/if}
            </p>
        {/if}
    {/if}
</div>

<style>
.cog-wrap    { display:flex; flex-direction:column; gap:8px; min-width:0; }
.cog-header  { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
.cog-mode-toggle { display:flex; width:100%; gap:3px; padding:2px; border:1px solid var(--color-border); border-radius:var(--radius-sm); background:var(--color-surface-0); }
.cog-mode-toggle :global(.al-btn) { flex:1; min-width:0; justify-content:center; }

.cog-preview { display:flex; align-items:center; gap:7px; min-height:20px; }
.cog-swatch  { width: 16px; height: 16px; border-radius: 3px; border: 1px solid rgba(255,255,255,0.15); flex-shrink: 0; }
.cog-idx     { font-family: monospace; font-size: 10px; color: var(--color-text-dim); }

.cog-palette-grid { display:grid; grid-template-columns:repeat(16, minmax(0, 1fr)); gap:2px; padding:3px 1px; }
.cog-pad {
    aspect-ratio: 1; border: none; border-radius: 1.5px;
    cursor: pointer; padding: 0; transition: transform 0.08s;
}
.cog-pad:hover:not(.disabled) {
    transform: scale(1.35); z-index: 2; position: relative;
    box-shadow: 0 0 0 1.5px rgba(255,255,255,0.6);
}
.cog-pad.selected { box-shadow: 0 0 0 2px white; z-index: 3; position: relative; transform: scale(1.2); }
.cog-pad.disabled { opacity: 0.15; cursor: not-allowed; }

.cog-grad-bar {
    height:20px; display:flex; border-radius:var(--radius-xs);
    overflow: hidden; border: 1px solid var(--color-border);
}
.cog-cycle-row, .cog-hold-row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.cog-cycle-toggle { display:flex; gap:3px; }
.cog-pos-row       { display:flex; align-items:center; gap:7px; }
</style>
