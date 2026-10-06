<!-- src/components/studio/NodeInspector.svelte -->
<!--
    auto-generates inspector controls from a node's descriptor (NODE_DEFS)

    three states, each with its own icon and click behaviour:

      ◇  not animated at all (no automation lane). click seeds one, adding
         a single breakpoint at the current playhead tick using the param's
         current value.
      ◆  animated, and there's a breakpoint exactly at the current playhead
         tick. click removes that one breakpoint; if it was the lane's only 
         point, the param goes back to fully static.
      ◈  animated, but no breakpoint sits exactly at the current playhead.
         click adds one there, using the param's current (interpolated)
         value at this tick.

    a second small button next to it (only shown once a lane exists) jumps
    SplinePanel to the selected param's curve.
-->
<script>
import {
    kinetic, currentInstances, setParam, toggleNode, removeNode,
    setTimeRange, openComposite, rebakeComposite, unbakeComposite, renameNode,
    addAutoPoint, removeAutoPoints, updateAutoPoint,
} from '../../stores/kinetic.svelte.js';
import {
    registerRenameRequestHandler, unregisterRenameRequestHandler, requestCurveReveal,
} from '../../stores/kineticUiSignals.svelte.js';
import { onMount, onDestroy } from 'svelte';
import { NODE_DEFS } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { sampleAutomationLane, INTERP_TYPES, INTERP_LABELS } from '../../lib/aerolux/kinetic/automation.js';
import { editor } from '../../stores/velocity.svelte.js';
import KnobControl from './controls/KnobControl.svelte';
import ToggleControl from './controls/ToggleControl.svelte';
import SelectControl from './controls/SelectControl.svelte';
import TextControl from './controls/TextControl.svelte';
import ColourOrGradientControl from './controls/ColourOrGradientControl.svelte';
import ClipImportControl from './controls/ClipImportControl.svelte';
import { openNoteEditor, openSplineEditor } from '../../stores/kineticUiSignals.svelte.js';
import { convertClipToNote } from '../../stores/kinetic.svelte.js';
import { showToast } from '../../lib/aerolux/toast.js';

const instance = $derived(
    currentInstances().find(n => n.instanceId === kinetic.selectedInstanceId) ?? null
);
const def = $derived(instance ? NODE_DEFS[instance.nodeId] : null);

const outputTargetOptions = $derived([
    { value: 'canvas', label: 'Canvas (all devices)' },
    ...kinetic.devices.map(d => ({
        value: d.id,
        label: `${d.instanceNo}${d.isPrimary ? ' (primary)' : ''}`,
    })),
]);

// rename –––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
let renaming = $state(false);
let renameDraft = $state('');

function startRename() {
    if (!instance) return;
    renameDraft = instance.label || def?.label || '';
    renaming = true;
}
function commitRename() {
    if (!renaming) return;
    renaming = false;
    if (!instance) return;
    renameNode(instance.instanceId, renameDraft.trim());
}
function onRenameKeydown(e) {
    if (e.key === 'Enter') commitRename();
    if (e.key === 'Escape') renaming = false;
}

onMount(() => {
    const handler = (id) => {
        if (instance && instance.instanceId === id) startRename();
    };
    registerRenameRequestHandler(handler);
    return () => unregisterRenameRequestHandler(handler);
});

let lastInstanceId = null;
$effect(() => {
    const id = instance?.instanceId ?? null;
    if (id !== lastInstanceId) {
        lastInstanceId = id;
        renaming = false;
    }
});

// active range (timeRange) –––––––––––––––––––––––––––––––––––––––––
const hasRange = $derived(!!instance?.timeRange);
let draftStart = $state(0);
let draftEnd   = $state(480);
$effect(() => {
    if (instance?.timeRange) {
        draftStart = instance.timeRange.start ?? 0;
        draftEnd   = instance.timeRange.end ?? 480;
    }
});

function toggleRange() {
    if (!instance) return;
    if (hasRange) setTimeRange(instance.instanceId, null, null);
    else setTimeRange(instance.instanceId, draftStart, draftEnd);
}
function commitRange() {
    if (!instance || !hasRange) return;
    setTimeRange(instance.instanceId, draftStart, draftEnd);
}

// bake –––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
function handleRebake() {
    if (!instance) return;
    rebakeComposite(instance.instanceId, { palette: editor.palette, devices: kinetic.devices }, {});
}
function handleUnbake() {
    if (!instance) return;
    unbakeComposite(instance.instanceId);
}

// per-param animate control (◇ / ◆ / ◈) –––––––––––––––––––––––––––– 
function laneFor(key) { return instance?.automation?.[key]; }

/** @returns {'off'|'keyAtPlayhead'|'animatedNoKeyHere'} */
function animateState(key) {
    const lane = laneFor(key);
    if (!lane?.length) return 'off';
    const atPlayhead = lane.some(p => p.tick === kinetic.transport.playheadTick);
    return atPlayhead ? 'keyAtPlayhead' : 'animatedNoKeyHere';
}

function toggleKeyframe(key) {
    if (!instance) return;
    const t = kinetic.transport.playheadTick;
    const state = animateState(key);
    if (state === 'keyAtPlayhead') {
        removeAutoPoints(instance.instanceId, key, [t]);
        return;
    }
    addAutoPoint(instance.instanceId, key, t, displayValue(key));
}

function displayValue(key) {
    if (!instance) return undefined;
    const lane = laneFor(key);
    return lane?.length ? sampleAutomationLane(lane, kinetic.transport.playheadTick, instance.params[key]) : instance.params[key];
}

function commitParamValue(key, v) {
    if (!instance) return;
    const lane = laneFor(key);
    if (lane?.length) addAutoPoint(instance.instanceId, key, kinetic.transport.playheadTick, v);
    else setParam(instance.instanceId, key, v);
}

function animateIcon(state) {
    if (state === 'keyAtPlayhead') return '◆';
    if (state === 'animatedNoKeyHere') return '◈';
    return '◇';
}
function animateTitle(state) {
    if (state === 'keyAtPlayhead') return 'Keyframe at the current playhead. Click to remove it';
    if (state === 'animatedNoKeyHere') return 'Animated. Click to add a keyframe at the current playhead';
    return 'Not animated. Click to start keyframing at the current playhead';
}

function isParamVisible(param) {
    if (!param?.showWhen) return true;
    const conditions = Array.isArray(param.showWhen) ? param.showWhen : [param.showWhen];
    return conditions.every(condition => {
        if (typeof condition === 'function') return condition(instance.params, instance);
        if (typeof condition === 'string') return Boolean(instance.params?.[condition]);
        if (!condition || typeof condition !== 'object') return true;
        const actual = instance.params?.[condition.key];
        if ('equals' in condition) return actual === condition.equals;
        if ('notEquals' in condition) return actual !== condition.notEquals;
        if ('includes' in condition) return Array.isArray(condition.includes) ? condition.includes.includes(actual) : actual === condition.includes;
        if ('truthy' in condition) return Boolean(actual) === condition.truthy;
        return Boolean(actual);
    });
}

function jumpToKey(tick) { kinetic.transport.playheadTick = tick; }
function setKeyInterpolation(key, tick, interp) {
    updateAutoPoint(instance.instanceId, key, tick, { interp });
}
function formatTick(tick) { return Math.round(tick).toString().padStart(4, '0'); }

// note node

function handleConvertClip() {
    const r = convertClipToNote(instance.instanceId);
    if (!r.ok) { showToast(r.reason, 'error'); return; }
    if (r.hadAutomation) showToast('Speed/Transpose automation could not be converted and was dropped.', 'warning', 5000);
    else if (r.dropped) showToast(`${r.dropped} event(s) had no addressable pad`, 'info', 4000);
    openNoteEditor(instance.instanceId);
}

</script>

{#if instance && def}
    <div class="insp-header">
        <span class="insp-icon">{def.icon}</span>
        {#if renaming}
            <input
                class="al-text-input insp-rename-input"
                bind:value={renameDraft}
                onblur={commitRename}
                onkeydown={onRenameKeydown}
                autofocus
            />
        {:else}
            <span
                class="insp-label"
                ondblclick={startRename}
                title="Double-click to rename"
            >{instance.label || def.label}</span>
        {/if}
        <div class="insp-actions">
            <button
                class="al-btn al-btn-sm {instance.enabled ? '' : 'al-btn-danger'}"
                onclick={() => toggleNode(instance.instanceId)}
                title={instance.enabled ? 'Bypass' : 'Bypassed. Click to re-enable'}
            >{instance.enabled ? '⏺' : '⏸'}</button>
            <button class="al-btn al-btn-sm al-btn-ghost" onclick={() => removeNode(instance.instanceId)}>✕</button>
        </div>
    </div>

    <div class="insp-node-meta">
        <span class="insp-kind">{def.category}{def.subcategory ? ` / ${def.subcategory}` : ''}</span>
        {#if def.hint}<p class="al-hint-text insp-node-hint">{def.hint}</p>{/if}
    </div>

    {#if instance.nodeId === 'composite'}
        <div class="insp-composite-block">
            <button class="al-btn al-btn-blue" style="width:100%" onclick={() => openComposite(instance.instanceId)}>
                ▣ Open composite
            </button>
            <div class="insp-bake-row">
                <span class="al-status-pill">
                    <span class="al-status-dot {instance.baked ? 'ok' : ''}"></span>
                    {instance.baked ? 'Baked' : 'Not baked'}
                </span>
                {#if instance.baked}
                    <button class="al-btn" style="width:100%" onclick={() => openNoteEditor(instance.instanceId)}>
                        ♪ Open bake in Note editor
                    </button>
                    <button class="al-btn al-btn-sm" onclick={handleRebake}>↻ Re-bake</button>
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={handleUnbake}>Un-bake</button>
                {:else}
                    <button class="al-btn al-btn-sm al-btn-green" onclick={handleRebake}>⬢ Bake</button>
                {/if}
            </div>
        </div>
        <div class="al-divider"></div>
    {/if}
    {#if instance.nodeId === 'clipImport'}
        <button class="al-btn al-btn-blue" style="width:100%;margin-bottom:14px" onclick={handleConvertClip}>
            ♪ Convert to Note node
        </button>
    {/if}

    <div class="insp-params">
        {#each Object.entries(def.params) as [key, p]}
            {#if isParamVisible(p)}
            {@const value = displayValue(key)}
            {@const canAnimate = p.animatable === true && ['knob', 'float', 'int'].includes(p.type)}
            {@const state = canAnimate ? animateState(key) : null}
            {@const hasHint = Boolean(p.hint)}
            {@const compactControl = ['knob', 'toggle'].includes(p.type)}
            <section class="insp-param-card" class:insp-param-animated={canAnimate && state !== 'off'}>
                <div class="insp-param-head">
                    <p class="al-label insp-param-label">{p.label}</p>
                    {#if canAnimate}
                        <div class="insp-animate-row">
                            {#if state !== 'off'}
                                <button class="insp-reveal-btn" onclick={() => requestCurveReveal(instance.instanceId, key)} title="Open this curve in the Spline panel">{laneFor(key).length} keys ↗</button>
                            {/if}
                            <button
                                class="insp-animate-btn {state !== 'off' ? 'active' : ''} {state === 'keyAtPlayhead' ? 'at-playhead' : ''}"
                                onclick={() => toggleKeyframe(key)}
                                title={animateTitle(state)}
                                aria-label={animateTitle(state)}
                            >{animateIcon(state)}</button>
                        </div>
                    {/if}
                </div>
                {#if compactControl && hasHint}<p class="al-hint-text insp-field-hint">{p.hint}</p>{/if}
                <div class="insp-control-row" class:compact={compactControl}>
                    {#if p.type === 'knob'}
                        <KnobControl
                            label="" value={value} min={p.min} max={p.max}
                            unit={p.unit ?? ''} wrap={p.wrap ?? false} decimals={p.decimals ?? 0}
                            hint=""
                            onchange={v => commitParamValue(key, v)}
                        />
                    {:else if p.type === 'toggle'}
                        <ToggleControl
                            label="" value={value} hint=""
                            onchange={v => setParam(instance.instanceId, key, v)}
                        />
                    {:else if p.type === 'select'}
                        <SelectControl
                            label="" value={value}
                            options={(instance.nodeId === 'output' && key === 'target') ? outputTargetOptions : p.options}
                            hint=""
                            onchange={v => setParam(instance.instanceId, key, v)}
                        />
                    {:else if p.type === 'text'}
                        <TextControl label="" value={value ?? p.default} hint="" maxLength={p.maxLength ?? 128}
                            onchange={v => setParam(instance.instanceId, key, v)} />
                    {:else if p.type === 'colourOrGradient'}
                        <ColourOrGradientControl
                            label="" value={value} hint=""
                            onchange={v => setParam(instance.instanceId, key, v)}
                        />
                    {:else if p.type === 'clipImport'}
                        <ClipImportControl
                            label="" value={value}
                            onchange={v => setParam(instance.instanceId, key, v)}
                        />
                    {:else if p.type === 'int' || p.type === 'float'}
                        <div class="insp-number-wrap">
                            <input
                                type="number"
                                class="al-num-input"
                                value={value}
                                min={p.min}
                                max={p.max}
                                step={p.step ?? (p.type === 'int' ? 1 : 0.01)}
                                onchange={e => {
                                    const parsed = p.type === 'int' ? parseInt(e.currentTarget.value, 10) : parseFloat(e.currentTarget.value);
                                    if (Number.isFinite(parsed)) commitParamValue(key, parsed);
                                }}
                            />
                        </div>
                    {:else if instance.nodeId === 'noteNode'}
                        <div>
                            <button class="al-btn al-btn-blue" style="min-width:100%" onclick={() => openNoteEditor(instance.instanceId)}>♪ Open Note Roll</button>
                        </div>
                    {:else if p.type === 'splinePoints'}
                        <div class="insp-spline-summary">
                            <p class="al-label">{p.label}</p>
                            <p class="al-hint-text">{value?.points?.length ?? 0} points · {value?.curveType ?? 'linear'}</p>
                            <button class="al-btn al-btn-blue al-btn-sm" onclick={() => openSplineEditor(instance.instanceId)}>
                                ✎ Open editor
                            </button>
                        </div>
                    {/if}
                </div>
                {#if !compactControl && hasHint}<p class="al-hint-text insp-field-hint">{p.hint}</p>{/if}
                {#if canAnimate && state !== 'off'}
                    {@const lane = laneFor(key) ?? []}
                    {@const currentTick = kinetic.transport.playheadTick}
                    {@const currentKey = lane.find(point => point.tick === currentTick)}
                    <div class="insp-keyframe-tools">
                        <span class="insp-keyframe-status"><i></i>{currentKey ? 'Key at playhead' : 'Between keys'}</span>
                        <div class="insp-keyframe-actions">
                            <button class="insp-key-action" onclick={() => jumpToKey(lane[0].tick)} title="Jump to first key">⇤</button>
                            <button class="insp-key-action" onclick={() => jumpToKey(lane.filter(point => point.tick < currentTick).at(-1)?.tick ?? lane[0].tick)} title="Previous key">‹</button>
                            <button class="insp-key-action" onclick={() => jumpToKey(lane.find(point => point.tick > currentTick)?.tick ?? lane.at(-1).tick)} title="Next key">›</button>
                            <button class="insp-key-action" onclick={() => jumpToKey(lane.at(-1).tick)} title="Jump to last key">⇥</button>
                        </div>
                        {#if currentKey}
                            <label class="insp-interp-select" title="Interpolation from this key to the next">
                                <span>Curve</span>
                                <select value={currentKey.interp ?? 'linear'} onchange={e => setKeyInterpolation(key, currentTick, e.currentTarget.value)}>
                                    {#each INTERP_TYPES as interp}<option value={interp}>{INTERP_LABELS[interp]}</option>{/each}
                                </select>
                            </label>
                        {/if}
                    </div>
                    <div class="insp-key-strip" aria-label="Keyframe positions">
                        {#each lane as point}
                            <button class="insp-key-marker" class:current={point.tick === currentTick}
                                style="--key-position:{kinetic.transport.totalDuration > 0 ? Math.max(0, Math.min(100, point.tick / kinetic.transport.totalDuration * 100)) : 0}%"
                                onclick={() => jumpToKey(point.tick)} title="Key at tick {formatTick(point.tick)} · {point.value}"></button>
                        {/each}
                        <span class="insp-playhead-marker" style="--playhead-position:{kinetic.transport.totalDuration > 0 ? Math.max(0, Math.min(100, currentTick / kinetic.transport.totalDuration * 100)) : 0}%"></span>
                    </div>
                {/if}
            </section>
            {/if}
        {/each}
    </div>

    <div class="al-divider"></div>

    <div class="insp-range-block">
        <div class="al-setting-row" style="padding:0 0 8px">
            <div>
                <div class="al-setting-label">Active range</div>
                <div class="al-setting-desc">Limit this node to a tick window instead of always-on.</div>
            </div>
            <label class="al-toggle-wrap">
                <input type="checkbox" checked={hasRange} onchange={toggleRange} />
                <span class="al-dim">{hasRange ? 'Limited' : 'Always active'}</span>
            </label>
        </div>
        {#if hasRange}
            <div class="insp-range-inputs">
                <label>
                    <span class="al-dim" style="font-size:10px">Start</span>
                    <input type="number" class="al-num-input" bind:value={draftStart} min="0" onchange={commitRange} />
                </label>
                <label>
                    <span class="al-dim" style="font-size:10px">End</span>
                    <input type="number" class="al-num-input" bind:value={draftEnd} min="0" onchange={commitRange} />
                </label>
            </div>
        {/if}
    </div>
{:else}
    <p class="al-hint-text" style="padding:8px 0">Select a node in the graph to inspect it here.</p>
{/if}

<style>
.insp-header { display:flex; align-items:center; gap:8px; margin-bottom:10px; padding-bottom:9px; border-bottom:1px solid var(--color-border); }
.insp-icon  { font-size: 18px; }
.insp-label { font-size: 14px; font-weight: 600; flex: 1; cursor: text; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.insp-rename-input { flex: 1; height: 26px; font-size: 13px; font-weight: 600; }
.insp-actions { display: flex; gap: 4px; }
.insp-params { display:flex; flex-direction:column; gap:0; }
.insp-number-wrap { flex: 1; }
.insp-node-meta { margin:0 0 16px; padding:0 0 12px; border-bottom:1px solid var(--color-border); }
.insp-kind { color:var(--color-text-dim); font-size:10px; text-transform:capitalize; }
.insp-node-hint { margin:4px 0 0; line-height:1.45; }
.insp-param-card { display:flex; flex-direction:column; gap:7px; padding:11px 0 12px; border-bottom:1px solid var(--color-border); }
.insp-param-head { display:flex; align-items:center; justify-content:space-between; gap:10px; min-height:22px; }
.insp-param-label { margin:0; line-height:1.35; }
.insp-animate-row { display:flex; align-items:center; justify-content:flex-end; gap:5px; flex-shrink:0; }
.insp-field-hint { margin:0; line-height:1.45; }
.insp-control-row { display:flex; align-items:center; min-width:0; }
.insp-control-row > :global(.knob-wrap), .insp-control-row > :global(.toggle-wrap), .insp-control-row > :global(.sel-wrap), .insp-control-row > :global(.txt-wrap), .insp-control-row > :global(.cog-wrap), .insp-control-row > :global(.clip-wrap), .insp-control-row > .insp-number-wrap { flex:1; min-width:0; }
.insp-control-row.compact { min-height:54px; }
.insp-control-row.compact > :global(.knob-wrap) { flex:0 0 auto; margin-left:auto; }
.insp-control-row.compact > :global(.toggle-wrap) { flex:0 0 auto; margin-left:auto; }
.insp-control-row:not(.compact) > :global(.knob-wrap) { align-items:center; flex-direction:row; justify-content:flex-end; gap:8px; }
.insp-control-row > :global(.knob-wrap) { align-items:center; flex-direction:row; gap:8px; }
.insp-control-row > :global(.knob-wrap) :global(.al-label) { display:none; }
.insp-control-row > :global(.knob-wrap) :global(.knob-body) { flex-shrink:0; }
.insp-control-row > :global(.knob-wrap) :global(.knob-body svg) { width:56px; height:56px; }
.insp-control-row > :global(.knob-wrap) :global(.knob-readout) { margin-top:-5px; }
.insp-control-row > :global(.toggle-wrap) { display:flex; align-items:center; justify-content:flex-end; }
.insp-control-row > :global(.toggle-wrap) :global(.al-setting-label), .insp-control-row > :global(.toggle-wrap) :global(.al-hint-text) { display:none; }
.insp-control-row > :global(.toggle-wrap) :global(.al-toggle-wrap) { margin:0; }
.insp-control-row > :global(.sel-wrap), .insp-control-row > :global(.txt-wrap), .insp-control-row > .insp-number-wrap { padding-top:2px; }
.insp-control-row > :global(.sel-wrap) :global(.al-label), .insp-control-row > :global(.txt-wrap) :global(.al-label) { display:none; }
.insp-control-row > :global(.sel-wrap) :global(.al-hint-text), .insp-control-row > :global(.txt-wrap) :global(.al-hint-text) { display:none; }
.insp-control-row :global(.al-select), .insp-control-row :global(.al-text-input), .insp-control-row :global(.al-num-input) { width:100%; }

.insp-composite-block { display:flex; flex-direction:column; gap:8px; margin-bottom:14px; }
.insp-bake-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }

.insp-range-block  { display:flex; flex-direction:column; gap:10px; padding-top:2px; }
.insp-range-inputs { display:flex; gap:12px; }
.insp-range-inputs label { display:flex; flex-direction:column; gap:3px; }

.insp-animate-btn {
    width: 22px; height: 22px; border-radius: var(--radius-sm, 4px);
    display: flex; align-items: center; justify-content: center;
    background: transparent; border: 1px solid var(--color-border);
    color: var(--color-text-dim); font-size: 11px; cursor: pointer;
    flex-shrink: 0;
}
.insp-animate-btn:hover  { border-color: var(--color-border-bright); color: var(--color-text-secondary); }
.insp-animate-btn.active { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); }
.insp-animate-btn.at-playhead { box-shadow:inset 0 -2px var(--color-accent); }
.insp-animate-btn:focus-visible, .insp-key-action:focus-visible, .insp-key-marker:focus-visible, .insp-reveal-btn:focus-visible { outline:2px solid var(--color-accent); outline-offset:2px; }
.insp-reveal-btn {
    background: transparent; border: none; padding: 3px 2px;
    font-size: 9px; color: var(--color-text-secondary); cursor: pointer;
    font-family: 'Geist Mono', monospace;
}
.insp-reveal-btn:hover { color: var(--color-accent-text); text-decoration: underline; }
.insp-keyframe-tools { display:flex; align-items:center; gap:6px; min-height:23px; }
.insp-keyframe-status { display:flex; align-items:center; gap:5px; flex:1; min-width:0; color:var(--color-text-dim); font-size:9px; }
.insp-keyframe-status i { width:5px; height:5px; border-radius:50%; background:var(--color-border-bright); }
.insp-keyframe-status:has(+ .insp-keyframe-actions) i { background:var(--color-accent); }
.insp-keyframe-actions { display:flex; gap:2px; }
.insp-key-action { width:21px; height:20px; border:1px solid var(--color-border); border-radius:var(--radius-sm, 4px); background:var(--color-surface-1); color:var(--color-text-secondary); cursor:pointer; font-size:12px; line-height:1; }
.insp-key-action:hover { border-color:var(--color-accent-border); color:var(--color-accent-text); }
.insp-interp-select { display:flex; align-items:center; gap:4px; padding-left:5px; border-left:1px solid var(--color-border); color:var(--color-text-dim); font-size:9px; }
.insp-interp-select select { max-width:82px; border:0; outline:0; background:transparent; color:var(--color-text-secondary); font-size:9px; }
.insp-key-strip { position:relative; height:4px; background:var(--color-surface-2); margin:2px 0 3px; }
.insp-key-marker { position:absolute; left:var(--key-position); top:50%; z-index:1; width:6px; height:6px; padding:0; border:1px solid var(--color-accent); border-radius:50%; background:var(--color-surface-0); transform:translate(-50%,-50%); cursor:pointer; }
.insp-key-marker.current { background:var(--color-accent); }
.insp-playhead-marker { position:absolute; left:var(--playhead-position); top:-3px; height:14px; width:1px; background:var(--color-text); opacity:.65; transform:translateX(-50%); pointer-events:none; }
</style>
