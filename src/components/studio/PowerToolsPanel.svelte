<!-- src/components/studio/PowerToolsPanel.svelte -->
<!-- one-shot bulk pattern edits: colour assignment, spatial/temporal transforms, misc -->
<script>
import { editor } from '../../stores/velocity.svelte.js';
import { availableGradients } from '../../stores/kinetic.svelte.js';
import { loadPresets } from '../../lib/aerolux/presets.js';
import { toHex } from '../../lib/aerolux/palette.js';
import * as T from '../../lib/aerolux/kinetic/noteTools.js';
import { onMount } from 'svelte';

let { pattern, selectedIds, apply = () => {} } = $props();

const hasSel = $derived(selectedIds.length > 0);
const scopeLabel = $derived(hasSel ? `${selectedIds.length} selected note${selectedIds.length === 1 ? '' : 's'}` : 'all notes (nothing selected)');

function run(label, result) {
    if (!result.ok) { apply({ ok: false, label, reason: result.reason }); return; }
    apply({ ok: true, label, pattern: result.pattern, affected: result.affected, skipped: result.skipped, ids: selectedIds });
}

let open = $state({ colour: true, transform: false, temporal: false, misc: false });
function toggle(k) { open[k] = !open[k]; }

// colour ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
let presets = $state([]);
onMount(async () => { presets = await loadPresets(); });
const gradientList = $derived([{ id: 'current', label: 'Current gradient (live)' }, ...presets.map(p => ({ id: p.id, label: p.name ?? p.id }))]);
let gradientId = $state('current');
let cycleMode = $state('synced');
let cycleTicks = $state(96);
let flatIndex = $state(8);
let rowTarget = $state('touched');
let blendTicks = $state(12);
let blendMode = $state('normal');

const swatchGrid = $derived.by(() => {
    const grid = [];
    for (let r = 0; r < 8; r++) for (let col = 0; col < 16; col++) {
        const idx = Math.floor(col / 4) * 32 + (7 - r) * 4 + (col % 4);
        const c = editor.palette[idx];
        grid.push({ idx, hex: c ? toHex(c.r, c.g, c.b) : '#000' });
    }
    return grid;
});

function doAssignGradient() { run('Assign gradient', T.assignGradient(pattern, hasSel ? selectedIds : null, { gradientId, cycleMode, cycleTicks, gradients: availableGradients.map })); }
function doAssignFlat(idx) { flatIndex = idx; run('Assign flat colour', T.assignFlatColour(pattern, hasSel ? selectedIds : null, idx)); }
function doRowDefault(idx) { run('Set row default', T.setRowDefaults(pattern, hasSel ? selectedIds : null, null, { mode: 'palette', index: idx })); }
function doClearRowDefault() { run('Clear row default', T.setRowDefaults(pattern, hasSel ? selectedIds : null, null, null)); }
function doLegatoBlend() { run('Legato crossfade', T.setLegatoBlend(pattern, hasSel ? selectedIds : null, { blendTicks, blendMode })); }

// transforms –––––––––––––––––––––––––––––––––––––––––––––––––––––––
let hueDeg = $state(30);
let rotDeg = $state(90);
let rotPivotMode = $state('selection');
let scaleAmt = $state(1.5);
let scalePivotMode = $state('selection');
let shiftDx = $state(0);
let shiftDy = $state(0);
let transposeRows = $state(1);
let mirrorAxis = $state('horizontal');
let mirrorPivotMode = $state('selection');
let lengthTicks = $state(24);

function doHue() { run('Hue Shift', T.hueShift(pattern, hasSel ? selectedIds : null, hueDeg, editor.palette)); }
function doRotate() { run('Rotate', T.rotateNotes(pattern, hasSel ? selectedIds : null, { degrees: rotDeg, pivotMode: rotPivotMode })); }
function doMirror() { run('Mirror', T.mirrorNotes(pattern, hasSel ? selectedIds : null, { axis: mirrorAxis, pivotMode: mirrorPivotMode })); }
function doScale() { run('Scale', T.scaleNotes(pattern, hasSel ? selectedIds : null, { scale: scaleAmt, pivotMode: scalePivotMode })); }
function doShift() { run('Shift', T.shiftNotes(pattern, hasSel ? selectedIds : null, { dx: shiftDx, dy: shiftDy })); }
function doTranspose() { run('Transpose', T.transpose(pattern, hasSel ? selectedIds : null, transposeRows)); }
function doSetLength() { run('Set length', T.setNoteLength(pattern, hasSel ? selectedIds : null, lengthTicks)); }
function doLegato() { run('Legato', T.legato(pattern, hasSel ? selectedIds : null)); }

// temporal ––––––––––––––––––––––––––––––––––––––––––––––––––––––––
let clockFactor = $state(2);
let clockAnchor = $state('earliest');
let remapCurve = $state('easeInOut');
let remapPinch = $state(0.5);
let remapSpan = $state('pattern');

function doClockScale() { run('Clock Scale', T.clockScale(pattern, hasSel ? selectedIds : null, { factor: clockFactor, anchorMode: clockAnchor })); }
function doTimeRemap() { run('Time Remap', T.timeRemap(pattern, hasSel ? selectedIds : null, { curveType: remapCurve, pinchAmount: remapPinch, span: remapSpan })); }

// misc ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
let humanizeRange = $state(0.15);
function doHumanize() { run('Humanize velocity', T.humanizeVelocity(pattern, hasSel ? selectedIds : null, humanizeRange)); }
function doDistribute() { run('Distribute evenly', T.distributeEvenly(pattern, hasSel ? selectedIds : null)); }
function doReverse() { run('Reverse in time', T.reverseInTime(pattern, hasSel ? selectedIds : null)); }
</script>

<div class="pt-wrap">
    <p class="al-hint-text pt-scope">Acts on: <strong>{scopeLabel}</strong></p>

    <div class="pt-section">
        <button class="pt-header" onclick={() => toggle('colour')}>{open.colour ? '▾' : '▸'} Colour assignment</button>
        {#if open.colour}
            <div class="pt-body">
                <p class="al-label">Assign gradient</p>
                <select class="al-select" bind:value={gradientId}>{#each gradientList as g}<option value={g.id}>{g.label}</option>{/each}</select>
                <div class="pt-row">
                    <button class="al-btn al-btn-sm {cycleMode === 'synced' ? 'al-btn-blue' : ''}" onclick={() => (cycleMode = 'synced')}>Synced</button>
                    <button class="al-btn al-btn-sm {cycleMode === 'perTrigger' ? 'al-btn-blue' : ''}" onclick={() => (cycleMode = 'perTrigger')}>Per-trigger</button>
                    <button class="al-btn al-btn-sm {cycleMode === 'individual' ? 'al-btn-blue' : ''}" onclick={() => (cycleMode = 'individual')}>Individual</button>
                </div>
                {#if cycleMode !== 'individual'}
                    <div class="pt-row">
                        <span class="al-hint-text">Cycle length (ticks)</span>
                        <input type="number" class="al-num-input" style="width:56px" bind:value={cycleTicks} min="1" />
                    </div>
                {:else}
                    <p class="al-hint-text" style="margin:4px 0">Each note becomes its own run of notes, one per gradient step, spread across its original duration.</p>
                {/if}
                <button class="al-btn al-btn-sm al-btn-blue" style="width:100%" onclick={doAssignGradient}>Apply gradient</button>

                <p class="al-label" style="margin-top:10px">Assign flat colour</p>
                <div class="pt-swatches">
                    {#each swatchGrid as s}
                        <button class="pt-swatch {flatIndex === s.idx ? 'current' : ''}" style="background:{s.hex}" disabled={s.idx === 0} onclick={() => doAssignFlat(s.idx)}></button>
                    {/each}
                </div>

                <p class="al-label" style="margin-top:10px">Row default colour</p>
                <p class="al-hint-text" style="margin:0 0 6px">Applies to rows touched by the scope above.</p>
                <div class="pt-swatches">
                    {#each swatchGrid as s}
                        <button class="pt-swatch" style="background:{s.hex}" disabled={s.idx === 0} onclick={() => doRowDefault(s.idx)}></button>
                    {/each}
                </div>
                <button class="al-btn al-btn-sm al-btn-ghost" style="width:100%;margin-top:4px" onclick={doClearRowDefault}>Clear row default</button>

                <div class="pt-tool">
                    <p class="al-label">Legato crossfade</p>
                    <p class="al-hint-text">Only affects notes already set to hold until the next note.</p>
                    <div class="pt-row">
                        <input type="number" class="al-num-input" bind:value={blendTicks} min="0" placeholder="ticks" />
                        <select class="al-select" bind:value={blendMode}>
                            <option value="normal">Normal</option>
                            <option value="add">Add</option>
                            <option value="subtract">Subtract</option>
                            <option value="multiply">Multiply</option>
                            <option value="divide">Divide</option>
                            <option value="max">Max</option>
                        </select>
                    </div>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doLegatoBlend}>Apply</button>
                </div>
            </div>
        {/if}
    </div>

    <div class="pt-section">
        <button class="pt-header" onclick={() => toggle('transform')}>{open.transform ? '▾' : '▸'} Spatial transforms</button>
        {#if open.transform}
            <div class="pt-body">
                <div class="pt-tool">
                    <p class="al-label">Hue Shift</p>
                    <div class="pt-row"><input type="range" min="-180" max="180" bind:value={hueDeg} /><span class="al-val">{hueDeg}°</span></div>
                    <p class="al-hint-text">Gradient-coloured notes are skipped.</p>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doHue}>Apply</button>
                </div>
                <div class="pt-tool">
                    <p class="al-label">Rotate</p>
                    <div class="pt-row"><input type="range" min="-180" max="180" bind:value={rotDeg} /><span class="al-val">{rotDeg}°</span></div>
                    <select class="al-select" bind:value={rotPivotMode}><option value="selection">Selection centre</option><option value="pattern">Pattern centre</option></select>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doRotate}>Apply</button>
                </div>
                <div class="pt-tool">
                    <p class="al-label">Mirror</p>
                    <div class="pt-row">
                        <button class="al-btn al-btn-sm {mirrorAxis === 'horizontal' ? 'al-btn-blue' : ''}" onclick={() => (mirrorAxis = 'horizontal')}>↔ Horizontal</button>
                        <button class="al-btn al-btn-sm {mirrorAxis === 'vertical' ? 'al-btn-blue' : ''}" onclick={() => (mirrorAxis = 'vertical')}>↕ Vertical</button>
                    </div>
                    <select class="al-select" bind:value={mirrorPivotMode}>
                        <option value="selection">Selection centre</option>
                        <option value="pattern">Pattern centre</option>
                    </select>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doMirror}>Apply</button>
                </div>
                <div class="pt-tool">
                    <p class="al-label">Scale</p>
                    <div class="pt-row"><input type="number" class="al-num-input" bind:value={scaleAmt} step="0.1" /></div>
                    <select class="al-select" bind:value={scalePivotMode}><option value="selection">Selection centre</option><option value="pattern">Pattern centre</option></select>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doScale}>Apply</button>
                </div>
                <div class="pt-tool">
                    <p class="al-label">Shift</p>
                    <div class="pt-row">
                        <input type="number" class="al-num-input" bind:value={shiftDx} placeholder="dx" />
                        <input type="number" class="al-num-input" bind:value={shiftDy} placeholder="dy" />
                    </div>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doShift}>Apply</button>
                </div>
                <div class="pt-tool">
                    <p class="al-label">Transpose (rows)</p>
                    <div class="pt-row"><input type="number" class="al-num-input" bind:value={transposeRows} /></div>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doTranspose}>Apply</button>
                </div>
            </div>
        {/if}
    </div>

    <div class="pt-section">
        <button class="pt-header" onclick={() => toggle('temporal')}>{open.temporal ? '▾' : '▸'} Temporal transforms</button>
        {#if open.temporal}
            <div class="pt-body">
                <div class="pt-tool">
                    <p class="al-label">Length</p>
                    <div class="pt-row">
                        <input type="number" class="al-num-input" bind:value={lengthTicks} min="1" placeholder="ticks" />
                        <button class="al-btn al-btn-sm" onclick={doSetLength}>Set length</button>
                    </div>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doLegato}>Legato (extend to next note)</button>
                </div>
                <div class="pt-tool">
                    <p class="al-label">Clock Scale</p>
                    <div class="pt-row"><input type="number" class="al-num-input" bind:value={clockFactor} min="0.01" step="0.1" /></div>
                    <select class="al-select" bind:value={clockAnchor}>
                        <option value="earliest">Earliest selected note</option>
                        <option value="zero">Tick 0</option>
                        <option value="centre">Selection centre</option>
                    </select>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doClockScale}>Apply</button>
                </div>
                <div class="pt-tool">
                    <p class="al-label">Time Remap</p>
                    <select class="al-select" bind:value={remapCurve}>
                        <option value="linear">Linear</option><option value="easeIn">Ease in</option>
                        <option value="easeOut">Ease out</option><option value="easeInOut">Ease in/out</option>
                        <option value="pinch">Pinch</option>
                    </select>
                    {#if remapCurve === 'pinch'}
                        <div class="pt-row"><input type="range" min="-1" max="1" step="0.05" bind:value={remapPinch} /><span class="al-val">{remapPinch}</span></div>
                    {/if}
                    <div class="pt-row">
                        <button class="al-btn al-btn-sm {remapSpan === 'pattern' ? 'al-btn-blue' : ''}" onclick={() => (remapSpan = 'pattern')}>Whole pattern</button>
                        <button class="al-btn al-btn-sm {remapSpan === 'selection' ? 'al-btn-blue' : ''}" onclick={() => (remapSpan = 'selection')}>Selection span</button>
                    </div>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doTimeRemap}>Apply</button>
                </div>
            </div>
        {/if}
    </div>

    <div class="pt-section">
        <button class="pt-header" onclick={() => toggle('misc')}>{open.misc ? '▾' : '▸'} Other bulk tools</button>
        {#if open.misc}
            <div class="pt-body">
                <div class="pt-tool">
                    <p class="al-label">Humanize velocity</p>
                    <div class="pt-row"><input type="range" min="0" max="1" step="0.01" bind:value={humanizeRange} /><span class="al-val">±{Math.round(humanizeRange * 100)}%</span></div>
                    <button class="al-btn al-btn-sm" style="width:100%" onclick={doHumanize}>Apply</button>
                </div>
                <button class="al-btn al-btn-sm" style="width:100%" onclick={doDistribute}>Distribute evenly in time</button>
                <button class="al-btn al-btn-sm" style="width:100%" onclick={doReverse}>Reverse in time</button>
            </div>
        {/if}
    </div>
</div>

<style>
.pt-wrap { display: flex; flex-direction: column; height: 100%; overflow-y: auto; padding: 10px; gap: 4px; }
.pt-scope { padding: 0 2px 6px; border-bottom: 1px solid var(--color-border); margin-bottom: 4px; }
.pt-header {
    display: block; width: 100%; text-align: left; padding: 6px 6px; background: transparent; border: none;
    border-radius: var(--radius-sm); color: var(--color-text-secondary); font-weight: 600; font-size: 12px;
    cursor: pointer; font-family: inherit;
    transition: background var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.pt-header:hover { color: var(--color-text); background: var(--color-surface-2); }
.pt-body { display: flex; flex-direction: column; gap: 6px; padding: 4px 4px 12px; }
.pt-tool { display: flex; flex-direction: column; gap: 4px; padding-bottom: 8px; border-bottom: 1px solid var(--color-border); }
.pt-tool:last-child { border-bottom: none; }
.pt-row { display: flex; align-items: center; gap: 6px; }
.pt-swatches { display: grid; grid-template-columns: repeat(16, 1fr); gap: 1.5px; }
.pt-swatch { aspect-ratio: 1; border: none; padding: 0; border-radius: 1.5px; cursor: pointer; }
.pt-swatch:hover:not(:disabled) { box-shadow: 0 0 0 1.5px rgba(255,255,255,0.7); position: relative; z-index: 1; }
.pt-swatch.current { box-shadow: 0 0 0 2px #fff; position: relative; z-index: 2; }
.pt-swatch:disabled { opacity: 0.15; cursor: not-allowed; }
</style>