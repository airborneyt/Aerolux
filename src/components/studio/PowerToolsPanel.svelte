<!-- src/components/studio/PowerToolsPanel.svelte -->
<script>
import { onMount } from 'svelte';
import { editor } from '../../stores/velocity.svelte.js';
import { availableGradients } from '../../stores/kinetic.svelte.js';
import { loadPresets } from '../../lib/aerolux/velocity/presets.js';
import { toHex } from '../../lib/aerolux/velocity/palette.js';
import * as T from '../../lib/aerolux/kinetic/noteTools.js';
import Segmented from './controls/Segmented.svelte';
import { t, formatNumber, formatPercent } from '../../stores/locale.svelte.js';

let { pattern, selectedIds = [], apply = () => {} } = $props();

// constants

const PIVOT = [
    { value: 'selection', labelKey: 'studio.powerTools.pivotSelection', titleKey: 'studio.powerTools.pivotSelectionTitle' },
    { value: 'pattern',   labelKey: 'studio.powerTools.pivotPattern',   titleKey: 'studio.powerTools.pivotPatternTitle' },
];
const CYCLE = [
    { value: 'synced',     labelKey: 'studio.powerTools.cycleSynced',  titleKey: 'studio.powerTools.cycleSyncedTitle' },
    { value: 'perTrigger', labelKey: 'studio.powerTools.cyclePerPad', titleKey: 'studio.powerTools.cyclePerPadTitle' },
    { value: 'individual', labelKey: 'studio.powerTools.cycleExpand',  titleKey: 'studio.powerTools.cycleExpandTitle' },
];
const CYCLE_HINT = $derived({
    synced:     t('studio.powerTools.cycleHintSynced'),
    perTrigger: t('studio.powerTools.cycleHintPerTrigger'),
    individual: t('studio.powerTools.cycleHintIndividual'),
});
const AXIS = [
    { value: 'horizontal', labelKey: 'studio.powerTools.axisHorizontal' },
    { value: 'vertical',   labelKey: 'studio.powerTools.axisVertical' },
];
const ANCHOR = [
    { value: 'earliest', labelKey: 'studio.powerTools.anchorStart',  titleKey: 'studio.powerTools.anchorStartTitle' },
    { value: 'zero',     labelKey: 'studio.powerTools.anchorZero',   titleKey: 'studio.powerTools.anchorZeroTitle' },
    { value: 'centre',   labelKey: 'studio.powerTools.anchorCentre', titleKey: 'studio.powerTools.anchorCentreTitle' },
];
const SPAN = [
    { value: 'pattern',   labelKey: 'studio.powerTools.spanPattern',   titleKey: 'studio.powerTools.spanPatternTitle' },
    { value: 'selection', labelKey: 'studio.powerTools.spanSelection', titleKey: 'studio.powerTools.spanSelectionTitle' },
];

// scope

const hasSel     = $derived(selectedIds.length > 0);
const empty      = $derived(pattern.notes.length === 0);
const scope      = $derived(hasSel ? selectedIds : null);
const scopeLabel = $derived(hasSel ? t('studio.graph.selectedCount', { count: formatNumber(selectedIds.length) }) : t('studio.powerTools.wholePattern'));

function run(label, result) {
    if (!result.ok) {
        apply({ ok: false, label, reason: result.reason });
        return;
    }
    apply({
        ok: true, label,
        pattern: result.pattern,
        affected: result.affected,
        skipped: result.skipped,
        ids: selectedIds,
    });
}

// sections

let expanded = $state({ colour: true, transform: false, timing: false, cleanup: false });
function toggleSection(id) { expanded[id] = !expanded[id]; }

// colour

let presets = $state([]);
onMount(async () => { presets = await loadPresets(); });

const gradientOptions = $derived([
    { id: 'current', label: t('studio.powerTools.liveGradient') },
    ...presets.map(p => ({ id: p.id, label: p.name ?? p.id })),
]);

let gradientId  = $state('current');
let cycleMode   = $state('synced');
let cycleTicks  = $state(96);
let lastFlat    = $state(null);

const swatchGrid = $derived.by(() => {
    const grid = [];
    for (let r = 0; r < 8; r++) {
        for (let col = 0; col < 16; col++) {
            const idx = Math.floor(col / 4) * 32 + (7 - r) * 4 + (col % 4);
            const c = editor.palette[idx];
            grid.push({ idx, hex: c ? toHex(c.r, c.g, c.b) : '#000' });
        }
    }
    return grid;
});

function doAssignGradient() {
    run(t('studio.powerTools.tool.gradient'), T.assignGradient(pattern, scope, {
        gradientId, cycleMode, cycleTicks, gradients: availableGradients.map,
    }));
}
function doFlat(idx) {
    lastFlat = idx;
    run(t('studio.powerTools.tool.flatColour'), T.assignFlatColour(pattern, scope, idx));
}
function doRowDefault(idx) {
    run(t('studio.powerTools.tool.rowDefault'), T.setRowDefaults(pattern, scope, null, { mode: 'palette', index: idx }));
}
function doClearRowDefault() {
    run(t('studio.powerTools.tool.clearRowDefault'), T.setRowDefaults(pattern, scope, null, null));
}

// transform

let hueDeg        = $state(30);
let rotDeg        = $state(90);
let rotPivot      = $state('selection');
let mirrorAxis    = $state('horizontal');
let mirrorPivot   = $state('selection');
let scaleAmt      = $state(1.5);
let scalePivot    = $state('selection');
let shiftDx       = $state(0);
let shiftDy       = $state(0);
let transposeRows = $state(1);

function doHue()       { run(t('studio.powerTools.tool.hueShift'), T.hueShift(pattern, scope, hueDeg, editor.palette)); }
function doRotate()    { run(t('studio.powerTools.tool.rotate'), T.rotateNotes(pattern, scope, { degrees: rotDeg, pivotMode: rotPivot })); }
function doMirror()    { run(t('studio.powerTools.tool.mirror'), T.mirrorNotes(pattern, scope, { axis: mirrorAxis, pivotMode: mirrorPivot })); }
function doScale()     { run(t('studio.powerTools.tool.scale'), T.scaleNotes(pattern, scope, { scale: scaleAmt, pivotMode: scalePivot })); }
function doShift()     { run(t('studio.powerTools.tool.shift'), T.shiftNotes(pattern, scope, { dx: shiftDx, dy: shiftDy })); }
function doTranspose() { run(t('studio.powerTools.tool.transpose'), T.transpose(pattern, scope, transposeRows)); }

// timing

let lengthTicks  = $state(24);
let clockFactor  = $state(2);
let clockAnchor  = $state('earliest');
let remapCurve   = $state('easeInOut');
let remapPinch   = $state(0.5);
let remapSpan    = $state('pattern');

const CURVE_OPTIONS = [
    { value: 'linear',    labelKey: 'studio.powerTools.curveLinear' },
    { value: 'easeIn',    labelKey: 'studio.powerTools.curveEaseIn' },
    { value: 'easeOut',   labelKey: 'studio.powerTools.curveEaseOut' },
    { value: 'easeInOut', labelKey: 'studio.powerTools.curveEaseInOut' },
    { value: 'pinch',     labelKey: 'studio.powerTools.curvePinch' },
];

function doSetLength() { run(t('studio.powerTools.tool.length'), T.setNoteLength(pattern, scope, lengthTicks)); }
function doLegato()    { run(t('studio.powerTools.tool.legato'), T.legato(pattern, scope)); }
function doClock()     { run(t('studio.powerTools.tool.clockScale'), T.clockScale(pattern, scope, { factor: clockFactor, anchorMode: clockAnchor })); }
function doRemap()     { run(t('studio.powerTools.tool.timeRemap'), T.timeRemap(pattern, scope, { curveType: remapCurve, pinchAmount: remapPinch, span: remapSpan })); }

// clean up

let humanizeRange = $state(0.15);

function doHumanize()  { run(t('studio.powerTools.tool.humaniseVelocity'), T.humanizeVelocity(pattern, scope, humanizeRange)); }
function doDistribute(){ run(t('studio.powerTools.tool.distributeEvenly'), T.distributeEvenly(pattern, scope)); }
function doReverse()   { run(t('studio.powerTools.tool.reverseInTime'), T.reverseInTime(pattern, scope)); }
</script>

{#snippet sectionHead(id, label, count)}
    <button
        class="pt-section-head"
        aria-expanded={expanded[id]}
        aria-controls={expanded[id] ? `pt-${id}` : undefined}
        onclick={() => toggleSection(id)}
    >
        <span class="pt-chev {expanded[id] ? 'open' : ''}" aria-hidden="true">›</span>
        <span class="pt-section-label">{label}</span>
        <span class="pt-count">{count}</span>
    </button>
{/snippet}

{#snippet toolHead(name, onApply)}
    <div class="pt-tool-head">
        <span class="pt-tool-name">{name}</span>
        <button class="pt-apply" onclick={onApply} disabled={empty} aria-label={t('studio.powerTools.applyAria', { name })} title={t('studio.powerTools.applyAria', { name })}>{t('common.apply')}</button>
    </div>
{/snippet}

<div class="pt">
    <header class="pt-head">
        <div class="pt-head-row">
            <h2 class="pt-title">{t('studio.powerTools.title')}</h2>
            <span class="pt-scope {hasSel ? 'sel' : ''}">{scopeLabel}</span>
        </div>
        <p class="pt-note al-hint-text">
            {#if empty}
                {t('studio.powerTools.noteEmpty')}
            {:else}
                {hasSel ? t('studio.powerTools.scopeNoteSelection') : t('studio.powerTools.scopeNotePattern')}
            {/if}
        </p>
    </header>

    <div class="pt-body">

        <!-- colour -->
        <section class="pt-section">
            {@render sectionHead('colour', t('kinetic.category.colour'), 3)}
            {#if expanded.colour}
                <div class="pt-section-body" id="pt-colour">
                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.gradient'), doAssignGradient)}
                        <div class="pt-controls">
                            <div class="al-field">
                                <span class="al-field-label">{t('studio.powerTools.source')}</span>
                                <select class="al-select" bind:value={gradientId} aria-label={t('studio.powerTools.gradientSourceAria')}>
                                    {#each gradientOptions as g (g.id)}
                                        <option value={g.id}>{g.label}</option>
                                    {/each}
                                </select>
                            </div>
                            <Segmented size="sm" label={t('studio.powerTools.cycleMode')} value={cycleMode} options={CYCLE} onchange={v => (cycleMode = v)} />
                            {#if cycleMode !== 'individual'}
                                <label class="pt-field">
                                    <span>{t('studio.powerTools.cycleLength')}</span>
                                    <span class="pt-input">
                                        <input type="number" class="al-num-input pt-num" min="1" bind:value={cycleTicks} />
                                        <em>{t('studio.powerTools.ticks')}</em>
                                    </span>
                                </label>
                            {/if}
                        </div>
                        <p class="al-hint-text">{CYCLE_HINT[cycleMode]}</p>
                    </div>

                    <div class="pt-tool">
                        <div class="pt-tool-head">
                            <span class="pt-tool-name">{t('studio.powerTools.tool.flatColour')}</span>
                            <span class="pt-tool-note">{t('studio.powerTools.clickSwatch')}</span>
                        </div>
                        <div class="al-swatch-grid" role="group" aria-label={t('studio.powerTools.flatPaletteAria')}>
                            {#each swatchGrid as s (s.idx)}
                                <button
                                    class="al-swatch {s.idx === 0 ? 'reserved' : ''} {lastFlat === s.idx ? 'current' : ''}"
                                    style={s.idx === 0 ? '' : `background:${s.hex}`}
                                    disabled={s.idx === 0 || empty}
                                    onclick={() => doFlat(s.idx)}
                                    aria-label={t('studio.powerTools.paletteIndexAria', { index: formatNumber(s.idx) })}
                                    title={s.idx === 0 ? t('studio.powerTools.indexReserved') : t('studio.powerTools.indexTitle', { index: formatNumber(s.idx) })}
                                ></button>
                            {/each}
                        </div>
                    </div>

                    <div class="pt-tool">
                        <div class="pt-tool-head">
                            <span class="pt-tool-name">{t('studio.powerTools.tool.rowDefault')}</span>
                            <button class="pt-apply pt-apply-quiet" onclick={doClearRowDefault} disabled={empty}>{t('studio.clip.clear')}</button>
                        </div>
                        <p class="al-hint-text">{t('studio.powerTools.rowDefaultHint')}</p>
                        <div class="al-swatch-grid" role="group" aria-label={t('studio.powerTools.rowDefaultPaletteAria')}>
                            {#each swatchGrid as s (s.idx)}
                                <button
                                    class="al-swatch {s.idx === 0 ? 'reserved' : ''}"
                                    style={s.idx === 0 ? '' : `background:${s.hex}`}
                                    disabled={s.idx === 0 || empty}
                                    onclick={() => doRowDefault(s.idx)}
                                    aria-label={t('studio.powerTools.rowDefaultIndexAria', { index: formatNumber(s.idx) })}
                                    title={s.idx === 0 ? t('studio.powerTools.indexReserved') : t('studio.powerTools.indexTitle', { index: formatNumber(s.idx) })}
                                ></button>
                            {/each}
                        </div>
                    </div>
                </div>
            {/if}
        </section>

        <!-- transform -->
        <section class="pt-section">
            {@render sectionHead('transform', t('studio.powerTools.sectionTransform'), 6)}
            {#if expanded.transform}
                <div class="pt-section-body" id="pt-transform">
                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.hueShift'), doHue)}
                        <div class="pt-range">
                            <input type="range" min="-180" max="180" step="1" bind:value={hueDeg} aria-label={t('studio.powerTools.hueShiftAria')} />
                            <output class="pt-out">{hueDeg}°</output>
                        </div>
                        <p class="al-hint-text">{t('studio.powerTools.hueHint')}</p>
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.rotate'), doRotate)}
                        <div class="pt-range">
                            <input type="range" min="-180" max="180" step="1" bind:value={rotDeg} aria-label={t('studio.powerTools.rotationAria')} />
                            <output class="pt-out">{rotDeg}°</output>
                        </div>
                        <Segmented size="sm" label={t('studio.powerTools.rotateAround')} value={rotPivot} options={PIVOT} onchange={v => (rotPivot = v)} />
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.mirror'), doMirror)}
                        <Segmented size="sm" label={t('studio.powerTools.mirrorAxis')} value={mirrorAxis} options={AXIS} onchange={v => (mirrorAxis = v)} />
                        <Segmented size="sm" label={t('studio.powerTools.mirrorAround')} value={mirrorPivot} options={PIVOT} onchange={v => (mirrorPivot = v)} />
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.scale'), doScale)}
                        <div class="pt-controls">
                            <label class="pt-field">
                                <span>{t('kinetic.param.clockScale.factor.label')}</span>
                                <input type="number" class="al-num-input pt-num" step="0.1" bind:value={scaleAmt} />
                            </label>
                        </div>
                        <Segmented size="sm" label={t('studio.powerTools.scaleAround')} value={scalePivot} options={PIVOT} onchange={v => (scalePivot = v)} />
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.shift'), doShift)}
                        <div class="pt-controls pt-controls-row">
                            <label class="pt-field">
                                <span>{t('studio.powerTools.columns')}</span>
                                <input type="number" class="al-num-input pt-num" step="1" bind:value={shiftDx} />
                            </label>
                            <label class="pt-field">
                                <span>{t('kinetic.param.text.rows.label')}</span>
                                <input type="number" class="al-num-input pt-num" step="1" bind:value={shiftDy} />
                            </label>
                        </div>
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.transpose'), doTranspose)}
                        <div class="pt-controls">
                            <label class="pt-field">
                                <span>{t('kinetic.param.text.rows.label')}</span>
                                <input type="number" class="al-num-input pt-num" step="1" bind:value={transposeRows} />
                            </label>
                        </div>
                    </div>
                </div>
            {/if}
        </section>

        <!-- timing -->
        <section class="pt-section">
            {@render sectionHead('timing', t('studio.powerTools.sectionTiming'), 4)}
            {#if expanded.timing}
                <div class="pt-section-body" id="pt-timing">
                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.length'), doSetLength)}
                        <div class="pt-controls">
                            <label class="pt-field">
                                <span>{t('studio.powerTools.ticks')}</span>
                                <input type="number" class="al-num-input pt-num" min="1" bind:value={lengthTicks} />
                            </label>
                        </div>
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.legato'), doLegato)}
                        <p class="al-hint-text">{t('studio.powerTools.legatoHint')}</p>
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.clockScale'), doClock)}
                        <div class="pt-controls">
                            <label class="pt-field">
                                <span>{t('kinetic.param.clockScale.factor.label')}</span>
                                <input type="number" class="al-num-input pt-num" min="0.01" step="0.1" bind:value={clockFactor} />
                            </label>
                        </div>
                        <Segmented size="sm" label={t('studio.powerTools.anchor')} value={clockAnchor} options={ANCHOR} onchange={v => (clockAnchor = v)} />
                        <p class="al-hint-text">{t('studio.powerTools.clockHint')}</p>
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.timeRemap'), doRemap)}
                        <div class="al-field">
                            <span class="al-field-label">{t('studio.powerTools.curve')}</span>
                            <select class="al-select" bind:value={remapCurve} aria-label={t('studio.powerTools.remapCurveAria')}>
                                {#each CURVE_OPTIONS as c (c.value)}
                                    <option value={c.value}>{t(c.labelKey)}</option>
                                {/each}
                            </select>
                        </div>
                        {#if remapCurve === 'pinch'}
                            <div class="pt-range">
                                <input type="range" min="-1" max="1" step="0.05" bind:value={remapPinch} aria-label={t('kinetic.param.timeRemap.pinchAmount.label')} />
                                <output class="pt-out">{formatNumber(remapPinch, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</output>
                            </div>
                        {/if}
                        <Segmented size="sm" label={t('studio.powerTools.remapSpan')} value={remapSpan} options={SPAN} onchange={v => (remapSpan = v)} />
                    </div>
                </div>
            {/if}
        </section>

        <!-- clean up -->
        <section class="pt-section">
            {@render sectionHead('cleanup', t('studio.powerTools.sectionCleanup'), 3)}
            {#if expanded.cleanup}
                <div class="pt-section-body" id="pt-cleanup">
                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.humaniseVelocity'), doHumanize)}
                        <div class="pt-range">
                            <input type="range" min="0" max="1" step="0.01" bind:value={humanizeRange} aria-label={t('studio.powerTools.velocityRandomnessAria')} />
                            <output class="pt-out">±{formatPercent(humanizeRange)}</output>
                        </div>
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.distributeEvenly'), doDistribute)}
                        <p class="al-hint-text">{t('studio.powerTools.distributeHint')}</p>
                    </div>

                    <div class="pt-tool">
                        {@render toolHead(t('studio.powerTools.tool.reverseInTime'), doReverse)}
                        <p class="al-hint-text">{t('studio.powerTools.reverseHint')}</p>
                    </div>
                </div>
            {/if}
        </section>
    </div>
</div>

<style>
.pt {
    display:        flex;
    flex-direction: column;
    height:         100%;
    min-height:     0;
}

.pt-head {
    flex-shrink:   0;
    padding:       12px var(--space-3) 11px;
    border-bottom: 1px solid var(--color-border);
}
.pt-head-row {
    display:         flex;
    align-items:     center;
    justify-content: space-between;
    gap:             8px;
}
.pt-title {
    font-size:   var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.005em;
}
.pt-scope {
    padding:       2px 8px;
    border:        1px solid var(--color-border);
    border-radius: var(--radius-full);
    background:    var(--color-surface-1);
    color:         var(--color-text-secondary);
    font-size:     var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    white-space:   nowrap;
}
.pt-scope.sel {
    background:   var(--color-accent-subtle);
    border-color: var(--color-accent-border);
    color:        var(--color-accent-text);
}
.pt-note { margin: 6px 0 0; color: var(--color-text-secondary); }

.pt-body {
    flex:       1;
    min-height: 0;
    display:    flex;
    flex-direction: column;
    gap:        var(--space-2);
    padding:    var(--space-2);
    overflow-y: auto;
}

/* each tool family is one grouped card, like the inspector modules */
.pt-section {
    flex:            0 0 auto;
    border:          1px solid var(--color-border);
    border-radius:   var(--radius-md);
    background:      var(--color-surface-0);
    overflow:        hidden;
}

.pt-section-head {
    display:       flex;
    align-items:   center;
    gap:           7px;
    width:         100%;
    height:        32px;
    padding:       0 10px;
    border:        0;
    background:    var(--color-surface-1);
    color:         var(--color-text-secondary);
    font:          inherit;
    font-size:     var(--font-size-2xs);
    font-weight:   var(--font-weight-semibold);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    text-align:    left;
    cursor:        pointer;
    transition:    background var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.pt-section-head:hover { background: var(--color-surface-2); color: var(--color-text); }
.pt-section-head:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--color-accent-glow); }

.pt-chev {
    display:    inline-block;
    width:      10px;
    font-size:  var(--font-size-2xs);
    color:      var(--color-text-secondary);
    transition: transform var(--duration-fast) var(--ease-smooth);
}
.pt-chev.open { transform: rotate(90deg); }
.pt-count {
    margin-left:          auto;
    font-size:            var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    letter-spacing:       0;
    color:                var(--color-text-secondary);
}

.pt-section-body { border-top: 1px solid var(--color-border); }

.pt-tool {
    display:        flex;
    flex-direction: column;
    gap:            8px;
    padding:        10px var(--space-3) 11px;
}
.pt-tool + .pt-tool { border-top: 1px solid var(--color-border); }

.pt-tool-head {
    display:         flex;
    align-items:     center;
    justify-content: space-between;
    gap:             8px;
    min-height:      22px;
}
.pt-tool-name {
    font-size:   var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    color:       var(--color-text);
}
.pt-tool-note {
    font-size: var(--font-size-2xs);
    color:     var(--color-text-secondary);
}

.pt-apply {
    height:        24px;
    padding:       0 10px;
    border:        1px solid var(--color-border-bright);
    border-radius: var(--radius-sm);
    background:    var(--color-surface-1);
    color:         var(--color-text-secondary);
    font:          inherit;
    font-size:     var(--font-size-2xs);
    font-weight:   var(--font-weight-semibold);
    letter-spacing: 0.02em;
    cursor:        pointer;
    transition:    background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.pt-apply:hover:not(:disabled) {
    border-color: var(--color-accent-border);
    background:   var(--color-accent-subtle);
    color:        var(--color-accent-text);
}
.pt-apply:active:not(:disabled) { transform: scale(0.97); }
.pt-apply:disabled { opacity: 0.35; cursor: not-allowed; }
.pt-apply:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.pt-apply-quiet {
    background:   transparent;
    border-color: transparent;
    color:        var(--color-text-secondary);
}
.pt-apply-quiet:hover:not(:disabled) {
    border-color: var(--color-border-bright);
    background:   var(--color-surface-2);
    color:        var(--color-text);
}

.pt-controls {
    display:        flex;
    flex-direction: column;
    gap:            8px;
}
.pt-controls-row {
    flex-direction: row;
    gap:            10px;
}
.pt-controls-row .pt-field { flex: 1; }

.pt-field {
    display:         flex;
    align-items:     center;
    justify-content: space-between;
    gap:             8px;
    font-size:       var(--font-size-xs);
    color:           var(--color-text-secondary);
}
.pt-input {
    display:     flex;
    align-items: center;
    gap:         6px;
}
.pt-input em {
    font-style: normal;
    font-size:  var(--font-size-2xs);
    color:      var(--color-text-secondary);
}
.pt-num {
    width:      76px;
    height:     30px;
    text-align: right;
}

.pt-range {
    display:     flex;
    align-items: center;
    gap:         10px;
}
.pt-range input { flex: 1; min-width: 0; accent-color: var(--color-accent); }
.pt-out {
    min-width:            44px;
    text-align:           right;
    font-size:            var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    color:                var(--color-text-secondary);
}
</style>
