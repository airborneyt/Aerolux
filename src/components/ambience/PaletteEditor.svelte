<!-- src/components/ambience/PaletteEditor.svelte -->
<script>
import { untrack } from 'svelte';
import { save, open } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { showToast } from '../../lib/aerolux/toast.js';
import { rgb63ToHex, hexToRgb63, rgb63ToCss } from '../../lib/aerolux/ambience/ambienceColour.js';
import { paletteText, setPaletteText, dayStrip } from '../../stores/ambience.svelte.js';
import { t } from '../../stores/locale.svelte.js';

let { layerId, latitude = 0, longitude = 0 } = $props();

let rows = $state([]);       
let name = $state('Sky');
let loadedKey = $state('');  
let error = $state('');
let busy = $state(false);
let strip = $state([]);
let stripRevision = $state(0);

const dirty = $derived(JSON.stringify(toDoc()) !== loadedKey);

function toDoc() {
    return {
        ambience_palette: 1,
        name,
        kind: 'sky',
        keyframes: rows.map(r => ({
            elevation: Number(r.elevation),
            zenith: hexToRgb63(r.zenith),
            horizon: hexToRgb63(r.horizon),
        })),
    };
}


function adopt(text) {
    const doc = JSON.parse(text);
    name = doc.name;
    rows = doc.keyframes.map(k => ({
        elevation: k.elevation,
        zenith: rgb63ToHex(k.zenith),
        horizon: rgb63ToHex(k.horizon),
    }));
    loadedKey = JSON.stringify({
        ambience_palette: 1,
        name: doc.name,
        kind: 'sky',
        keyframes: doc.keyframes.map(k => ({ elevation: Number(k.elevation), zenith: k.zenith, horizon: k.horizon })),
    });
    error = '';
}

async function load() {
    try {
        adopt(await paletteText(layerId));
    } catch (e) {
        error = String(e);
    }
}

$effect(() => {
    const id = layerId;
    if (id) untrack(() => load());
});

$effect(() => {
    const lat = latitude, lon = longitude, rev = stripRevision, id = layerId;
    if (!id) return;
    const d = new Date();
    const utcMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000;
    dayStrip(id, utcMidnight, 96)
        .then(s => { strip = s; })
        .catch(e => { error = String(e); });
});

function addRow() {
    // insert into the widest empty span
    const used = [...new Set(rows.map(r => Number(r.elevation)).filter(Number.isFinite))];
    const bounds = [...new Set([-90, 90, ...used])].sort((a, b) => a - b);
    let bestGap = 0;
    let bestValue = 0;
    for (let i = 1; i < bounds.length; i++) {
        const gap = bounds[i] - bounds[i - 1];
        if (gap > bestGap) {
            bestGap = gap;
            bestValue = (bounds[i] + bounds[i - 1]) / 2;
        }
    }
    let elevation = Math.round(bestValue * 100) / 100;
    if (used.includes(elevation)) elevation = bestValue;
    rows = [...rows, {
        elevation,
        zenith: '#000000',
        horizon: '#000000',
    }];
}

function removeRow(i) {
    rows = rows.filter((_, j) => j !== i);
}

async function apply() {
    busy = true;
    error = '';
    try {
        const sorted = [...rows].sort((a, b) => Number(b.elevation) - Number(a.elevation));
        rows = sorted;
        await setPaletteText(layerId, JSON.stringify(toDoc()));
        loadedKey = JSON.stringify(toDoc());
        stripRevision += 1;
        showToast(t('toasts.ambience.paletteApplied'), 'success', 1600);
    } catch (e) {
        error = String(e);
    } finally {
        busy = false;
    }
}

function revert() {
    load();
}

async function exportPalette() {
    try {
        const text = await paletteText(layerId);
        const path = await save({
            defaultPath: 'sky.ambience-palette.json',
            filters: [{ name: t('ambience.palette.paletteFilter'), extensions: ['json'] }],
        });
        if (!path) return;
        await writeTextFile(path, text);
        showToast(t('toasts.ambience.paletteExported'), 'success', 1600);
    } catch (e) {
        error = String(e);
    }
}

async function importPalette() {
    try {
        const picked = await open({ multiple: false, filters: [{ name: t('ambience.palette.paletteFilter'), extensions: ['json'] }] });
        const path = Array.isArray(picked) ? picked[0] : picked;
        if (!path) return;
        const text = await readTextFile(path);
        await setPaletteText(layerId, text);
        await load();
        stripRevision += 1;
        showToast(t('toasts.ambience.paletteImported'), 'success', 1600);
    } catch (e) {
        error = String(e);
    }
}

const hourLabels = ['00', '06', '12', '18', '24'];
</script>

<div class="pal">
    <div class="strip-block">
        <p class="strip-title">{t('ambience.palette.acrossTodayUtc')}</p>
        <div class="strip" role="img" aria-label={t('ambience.palette.stripLabel')}>
            {#each strip as c}
                <span style="background: {rgb63ToCss(c)}"></span>
            {/each}
        </div>
        <div class="hours" aria-hidden="true">
            {#each hourLabels as h}<span>{h}</span>{/each}
        </div>
    </div>

    <div class="table">
        <div class="table-row table-head" aria-hidden="true">
            <span>{t('ambience.palette.elevation')}</span>
            <span>{t('ambience.palette.zenith')}</span>
            <span>{t('ambience.palette.horizon')}</span>
            <span></span>
        </div>
        {#each rows as row, i (i)}
            <div class="table-row">
                <input
                    type="number"
                    class="al-num-input elev"
                    step="0.5" min="-90" max="90"
                    bind:value={row.elevation}
                    aria-label={t('ambience.palette.elevationAria', { index: i + 1 })}
                />
                <input type="color" class="swatch" bind:value={row.zenith} aria-label={t('ambience.palette.zenithAria', { index: i + 1 })} />
                <input type="color" class="swatch" bind:value={row.horizon} aria-label={t('ambience.palette.horizonAria', { index: i + 1 })} />
                <button
                    class="al-icon-btn"
                    aria-label={t('ambience.palette.removeKeyframeAria', { index: i + 1 })}
                    title={t('ambience.palette.removeKeyframe')}
                    onclick={() => removeRow(i)}
                    disabled={rows.length <= 2}
                >×</button>
            </div>
        {/each}
        <button class="al-btn al-btn-sm al-btn-ghost add" onclick={addRow}>{t('ambience.palette.addKeyframe')}</button>
    </div>

    {#if error}<p class="error" role="alert">{error}</p>{/if}

    <div class="actions">
        <button class="al-btn al-btn-sm" onclick={importPalette} disabled={busy}>{t('ambience.palette.import')}</button>
        <button class="al-btn al-btn-sm" onclick={exportPalette} disabled={busy}>{t('ambience.palette.export')}</button>
        <span class="spacer"></span>
        <button class="al-btn al-btn-sm al-btn-ghost" onclick={revert} disabled={busy || !dirty}>{t('ambience.palette.revert')}</button>
        <button class="al-btn al-btn-sm al-btn-primary" onclick={apply} disabled={busy || !dirty}>{t('common.apply')}</button>
    </div>
</div>

<style>
.pal { display: flex; flex-direction: column; gap: var(--space-4); }

.strip-block { display: flex; flex-direction: column; gap: var(--space-1); }
.strip-title { font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.strip {
    display: flex;
    height: 32px;
    border-radius: var(--radius-md);
    overflow: hidden;
    border: 1px solid var(--color-border);
}
.strip span { flex: 1; min-width: 0; }
.hours {
    display: flex;
    justify-content: space-between;
    font-family: 'Syne', monospace;
    font-size: var(--font-size-2xs);
    color: var(--color-text-secondary);
}

.table { display: flex; flex-direction: column; gap: var(--space-2); }
.table-row {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr) minmax(0, 1fr) 28px;
    align-items: center;
    gap: var(--space-2);
}
.table-head span { font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.elev { width: 100%; text-align: center; }
.swatch {
    width: 100%;
    height: 28px;
    padding: 2px;
    border: 1px solid var(--color-border-input);
    border-radius: var(--radius-md);
    background: none;
    cursor: pointer;
}
.add { justify-self: start; }

.error { font-size: var(--font-size-xs); color: var(--color-danger); }

.actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
.spacer { flex: 1; }

.elev:focus-visible, .swatch:focus-visible, .al-btn:focus-visible, .al-icon-btn:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}

.al-btn-ghost { color: var(--color-text-secondary); }
</style>
