<!-- src/components/studio/SplineControlPanel.svelte -->
<script>
import { toHex } from '../../lib/aerolux/velocity/palette.js';
import { editor } from '../../stores/velocity.svelte.js';
import Segmented from './controls/Segmented.svelte';
import { t, formatNumber } from '../../stores/locale.svelte.js';

const HANDLE_OPTIONS = [
    { value: 'mirrored', labelKey: 'studio.splineControl.mirrored' },
    { value: 'broken', labelKey: 'studio.splineControl.broken' },
];

let { spline, selectedPointId = null, selectedPointIds = new Set(), onSelectPoint = () => {}, onChange = () => {}, onDeletePoint = () => {} } = $props();

function patch(p) { onChange({ ...spline, ...p }); }
function patchPoint(id, p) {
    onChange({ ...spline, points: spline.points.map(pt => pt.id === id ? { ...pt, ...p } : pt) });
}

const selected = $derived(spline.points.find(p => p.id === selectedPointId) ?? null);
const selectedIndex = $derived(spline.points.findIndex(p => p.id === selectedPointId));

let listEl = $state(null);
$effect(() => {
    if (!selectedPointId || !listEl) return;
    const row = [...listEl.querySelectorAll('.scp-point-row')].find(el => el.dataset.pointId === selectedPointId);
    row?.scrollIntoView({ block: 'nearest' });
});

const swatchGrid = Array.from({ length: 8 * 16 }, (_, i) => {
    const row = Math.floor(i / 16), col = i % 16;
    const idx = Math.floor(col / 4) * 32 + (7 - row) * 4 + (col % 4);
    return idx;
});
function hexFor(idx) {
    const c = editor.palette[idx];
    return c ? toHex(c.r, c.g, c.b) : '#000';
}
const round2 = (n) => Math.round(n * 100) / 100;
</script>

<div class="scp-wrap">
    <section class="al-group scp-group" aria-labelledby="scp-curve-heading">
        <div class="al-group-head">
            <h3 class="al-group-title" id="scp-curve-heading">{t('studio.splineControl.curve')}</h3>
            <span class="scp-group-meta">{spline.closed ? t('studio.splineControl.closed') : t('studio.splineControl.open')}</span>
        </div>
        <div class="al-group-body scp-body">
            <label class="al-field">
                <span class="al-field-label">{t('studio.splineControl.type')}</span>
                <select class="al-select scp-select" value={spline.curveType} onchange={e => patch({ curveType: e.target.value })}>
                    <option value="linear">{t('studio.splineControl.curveLinear')}</option>
                    <option value="catmullRom">{t('studio.splineControl.catmullRom')}</option>
                    <option value="cardinal">{t('studio.splineControl.cardinal')}</option>
                    <option value="bezier">{t('studio.splineControl.bezier')}</option>
                    <option value="bspline">{t('studio.splineControl.bspline')}</option>
                </select>
            </label>

            <label class="al-checkbox-label scp-check">
                <input type="checkbox" checked={spline.closed} onchange={e => patch({ closed: e.target.checked })} />
                {t('studio.splineControl.closedLoop')}
            </label>

            <div class="scp-slider">
                <div class="scp-slider-head">
                    <span class="al-field-label">{t('studio.splineControl.resolution')}</span>
                    <span class="scp-slider-value">{spline.resolution}</span>
                </div>
                <input type="range" min="2" max="60" step="1" value={spline.resolution} aria-label={t('studio.splineControl.resolutionAria')}
                    oninput={e => patch({ resolution: parseFloat(e.target.value) })} />
            </div>

            <div class="scp-slider">
                <div class="scp-slider-head">
                    <span class="al-field-label">{t('studio.splineControl.feather')}</span>
                    <span class="scp-slider-value">{formatNumber(spline.feather, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
                <input type="range" min="0" max="2" step="0.02" value={spline.feather} aria-label={t('studio.splineControl.featherAria')}
                    oninput={e => patch({ feather: parseFloat(e.target.value) })} />
            </div>
        </div>
    </section>

    <section class="al-group scp-group" aria-labelledby="scp-points-heading">
        <div class="al-group-head">
            <h3 class="al-group-title" id="scp-points-heading">{t('studio.splineControl.points')}</h3>
            <span class="scp-group-meta">{spline.points.length}</span>
        </div>
        <div class="scp-point-list" bind:this={listEl}>
            {#each spline.points as p, i (p.id)}
                <button class="scp-point-row {selectedPointIds.has(p.id) ? 'active' : ''}"
                    data-point-id={p.id}
                    type="button"
                    aria-pressed={selectedPointIds.has(p.id)}
                    onclick={e => onSelectPoint(p.id, e.shiftKey || e.metaKey || e.ctrlKey)}>
                    <span class="scp-point-swatch" style="background:{p.colourIndex != null ? hexFor(p.colourIndex) : 'var(--color-text-dim)'}"></span>
                    <span class="scp-point-index">{String(i + 1).padStart(2, '0')}</span>
                    <span class="scp-point-coord">{formatNumber(p.x, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}, {formatNumber(p.y, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
                    <span class="scp-point-width">{t('studio.splineControl.pointWidth', { width: formatNumber(p.width, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</span>
                </button>
            {/each}
        </div>
    </section>

    {#if selectedPointIds.size > 1}
        <section class="al-group scp-group" aria-labelledby="scp-selection-heading">
            <div class="al-group-head">
                <h3 class="al-group-title" id="scp-selection-heading">{t('studio.splineControl.selection')}</h3>
                <span class="scp-group-meta">{t('studio.splineControl.pointsCount', { count: selectedPointIds.size })}</span>
            </div>
            <div class="al-group-body scp-body">
                <div class="scp-slider">
                    <div class="scp-slider-head">
                        <span class="al-field-label">{t('kinetic.param.spline.widthMultiplier.label')}</span>
                    </div>
                    <input type="range" min="0.1" max="4" step="0.05" value="1" aria-label={t('studio.splineControl.scaleWidthsAria')}
                        oninput={e => onChange({ ...spline, points: spline.points.map(p =>
                            selectedPointIds.has(p.id) ? { ...p, width: Math.max(0.05, p.width * parseFloat(e.target.value)) } : p) })} />
                    <p class="scp-hint">{t('studio.splineControl.scaleWidthsHint')}</p>
                </div>

                <div class="al-field">
                    <span class="al-field-label">{t('studio.splineControl.colourOverride')}</span>
                    <div class="al-swatch-grid">
                        {#each swatchGrid as idx}
                            <button type="button" class="al-swatch" style="background:{hexFor(idx)}"
                                title={hexFor(idx)} aria-label={hexFor(idx)}
                                onclick={() => onChange({ ...spline, points: spline.points.map(p =>
                                    selectedPointIds.has(p.id) ? { ...p, colourIndex: idx } : p) })}></button>
                        {/each}
                    </div>
                </div>
            </div>
        </section>
    {:else if selected}
        <section class="al-group scp-group" aria-labelledby="scp-selection-heading">
            <div class="al-group-head">
                <h3 class="al-group-title" id="scp-selection-heading">{t('studio.splineControl.selectedPoint')}</h3>
                <span class="scp-group-meta">#{String(selectedIndex + 1).padStart(2, '0')}</span>
            </div>
            <div class="al-group-body scp-body">
                <div class="scp-fields">
                    <label class="al-field">
                        <span class="al-field-label">X</span>
                        <input type="number" class="al-num-input scp-num" value={round2(selected.x)} step="0.1" aria-label={t('studio.splineControl.pointXAria')}
                            onchange={e => patchPoint(selected.id, { x: parseFloat(e.target.value) })} />
                    </label>
                    <label class="al-field">
                        <span class="al-field-label">Y</span>
                        <input type="number" class="al-num-input scp-num" value={round2(selected.y)} step="0.1" aria-label={t('studio.splineControl.pointYAria')}
                            onchange={e => patchPoint(selected.id, { y: parseFloat(e.target.value) })} />
                    </label>
                </div>

                <div class="scp-slider">
                    <div class="scp-slider-head">
                        <span class="al-field-label">{t('studio.splineControl.width')}</span>
                        <span class="scp-slider-value">{formatNumber(selected.width, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                    <input type="range" min="0.05" max="6" step="0.05" value={selected.width} aria-label={t('studio.splineControl.pointWidthAria')}
                        oninput={e => patchPoint(selected.id, { width: parseFloat(e.target.value) })} />
                </div>

                <div class="al-field">
                    <span class="al-field-label">{t('studio.splineControl.colourOverride')}</span>
                    <div class="al-swatch-grid">
                        {#each swatchGrid as idx}
                            {#if idx === 0}
                                <button type="button" class="al-swatch al-swatch-inherit {selected.colourIndex == null ? 'current' : ''}"
                                    title={t('studio.splineControl.inheritColour')} aria-label={t('studio.splineControl.inheritColour')}
                                    aria-pressed={selected.colourIndex == null}
                                    onclick={() => patchPoint(selected.id, { colourIndex: null })}></button>
                            {:else}
                                <button type="button" class="al-swatch {selected.colourIndex === idx ? 'current' : ''}"
                                    style="background:{hexFor(idx)}"
                                    title={hexFor(idx)} aria-label={hexFor(idx)}
                                    aria-pressed={selected.colourIndex === idx}
                                    onclick={() => patchPoint(selected.id, { colourIndex: idx })}></button>
                            {/if}
                        {/each}
                    </div>
                </div>

                {#if spline.curveType === 'bezier'}
                    <div class="al-field">
                        <span class="al-field-label">{t('studio.splineControl.handleMode')}</span>
                        <Segmented
                            size="sm"
                            ariaLabel={t('studio.splineControl.handleMode')}
                            value={selected.handleMode}
                            options={HANDLE_OPTIONS}
                            onchange={v => patchPoint(selected.id, { handleMode: v })}
                        />
                        <p class="scp-hint">{t('studio.splineControl.handleHint')}</p>
                    </div>
                {/if}

                <button class="al-btn al-btn-sm al-btn-danger scp-delete" type="button"
                    onclick={() => onDeletePoint(selected.id)} disabled={spline.points.length <= 2}
                    title={spline.points.length <= 2 ? t('studio.splineControl.needTwoPoints') : t('studio.splineControl.deletePoint')}>
                    {t('studio.splineControl.deletePoint')}
                </button>
            </div>
        </section>
    {:else}
        <p class="al-note scp-note">{t('studio.splineControl.selectPointNote')}</p>
    {/if}
</div>

<style>
.scp-wrap {
    display:        flex;
    flex-direction: column;
    gap:            var(--space-3);
    height:         100%;
    padding:        var(--space-3);
    overflow-y:     auto;
    box-sizing:     border-box;
}

.scp-group { flex: 0 0 auto; }

.scp-group-meta {
    font-size:            var(--font-size-2xs);
    color:                var(--color-text-dim);
    font-variant-numeric: tabular-nums;
    white-space:          nowrap;
}

.scp-body {
    display:        flex;
    flex-direction: column;
    gap:            var(--space-3);
    padding-block:  var(--space-3);
}

.scp-select { height: 28px; font-size: var(--font-size-xs); }
.scp-check  { font-size: var(--font-size-xs); }

.scp-slider {
    display:        flex;
    flex-direction: column;
    gap:            6px;
}
.scp-slider-head {
    display:         flex;
    align-items:     baseline;
    justify-content: space-between;
    gap:             var(--space-2);
}
.scp-slider-value {
    font-size:            var(--font-size-2xs);
    color:                var(--color-text-secondary);
    font-variant-numeric: tabular-nums;
}

.scp-fields {
    display:               grid;
    grid-template-columns: 1fr 1fr;
    gap:                   var(--space-2);
}
.scp-num { width: 100%; height: 26px; font-size: var(--font-size-xs); }

.scp-point-list {
    display:        flex;
    flex-direction: column;
    gap:            2px;
    max-height:     206px; /* six 30px rows + gaps + padding */
    padding:        var(--space-2);
    overflow-y:     auto;
}
.scp-point-row {
    display:         flex;
    align-items:     center;
    gap:             var(--space-2);
    width:           100%;
    min-height:      30px;
    padding:         0 8px;
    border:          1px solid transparent;
    border-radius:   var(--radius-sm);
    background:      transparent;
    color:           var(--color-text-secondary);
    font-family:     inherit;
    font-size:       var(--font-size-xs);
    text-align:      left;
    cursor:          pointer;
    transition:
        background   var(--duration-fast) var(--ease-smooth),
        border-color var(--duration-fast) var(--ease-smooth),
        color        var(--duration-fast) var(--ease-smooth);
}
.scp-point-row:hover { background: var(--color-surface-1); color: var(--color-text); }
.scp-point-row:focus-visible {
    outline:        2px solid var(--color-accent);
    outline-offset: 1px;
    background:     var(--color-surface-1);
    color:          var(--color-text);
}
.scp-point-row.active {
    border-color: var(--color-accent-border);
    background:   var(--color-accent-subtle);
    color:        var(--color-accent-text);
}
.scp-point-swatch { width: 3px; height: 12px; flex: 0 0 auto; border-radius: 2px; }
.scp-point-index {
    width:                16px;
    flex:                 0 0 auto;
    color:                var(--color-text-dim);
    font-size:            var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
}
.scp-point-coord {
    flex:                 1 1 auto;
    min-width:            0;
    font-variant-numeric: tabular-nums;
}
.scp-point-width {
    flex:                 0 0 auto;
    color:                var(--color-text-dim);
    font-size:            var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
}
.scp-point-row.active .scp-point-index,
.scp-point-row.active .scp-point-width { color: inherit; opacity: 0.7; }

.scp-hint {
    margin:      0;
    font-size:   var(--font-size-2xs);
    line-height: var(--line-height-base);
    color:       var(--color-text-dim);
}

.scp-delete { width: 100%; }
.scp-delete:focus-visible {
    outline:        2px solid var(--color-accent);
    outline-offset: 2px;
}
.scp-note   { margin: 0; }
</style>
