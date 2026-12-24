<!-- src/components/studio/NodeInspector.svelte -->
<script>
import { onMount, onDestroy } from 'svelte';
import {
    kinetic, currentInstances, setParam, toggleNode, removeNode, setTimeRange, openComposite,
    rebakeComposite, unbakeComposite, renameNode, addAutoPoint, removeAutoPoints, updateAutoPoint,
    pushKineticUndo, runKineticBatch, seekTo, convertClipToNote, convertBakeToNote,
} from '../../stores/kinetic.svelte.js';
import { bakeCacheToPattern } from '../../lib/aerolux/kinetic/bake.js';
import {
    registerRenameRequestHandler, unregisterRenameRequestHandler,
    openNoteEditor, openSplineEditor,
} from '../../stores/kineticUiSignals.svelte.js';
import { NODE_DEFS } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { sampleAutomationLane } from '../../lib/aerolux/kinetic/automation.js';
import { editor } from '../../stores/velocity.svelte.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { airbot } from '../../stores/airbot/airbot.svelte.js';
import KnobControl from './controls/KnobControl.svelte';
import ToggleControl from './controls/ToggleControl.svelte';
import SelectControl from './controls/SelectControl.svelte';
import Segmented from './controls/Segmented.svelte';
import TextControl from './controls/TextControl.svelte';
import ColourOrGradientControl from './controls/ColourOrGradientControl.svelte';
import ClipImportControl from './controls/ClipImportControl.svelte';
import ScrubField from './controls/ScrubField.svelte';
import ParamRow from './inspector/ParamRow.svelte';
import KeyStrip from './inspector/KeyStrip.svelte';
import MirrorPreview from './MirrorPreview.svelte';
import { t } from '../../stores/locale.svelte.js';

const ANIMATABLE_TYPES = ['knob', 'float', 'int'];
const STACKED_TYPES    = ['colourOrGradient', 'clipImport', 'splinePoints', 'text', 'segmented', 'select'];
const CLIP_NODES       = ['composite', 'clipImport', 'airbot'];
const INSPECTOR_PREVIEWS = { mirror: MirrorPreview };
const DELETE_CONFIRM_MS  = 3000;

const instance = $derived(currentInstances().find(n => n.instanceId === kinetic.selectedInstanceId) ?? null);
const def      = $derived(instance ? NODE_DEFS[instance.nodeId] : null);
const Preview  = $derived(def?.inspectorPreview ? (INSPECTOR_PREVIEWS[def.inspectorPreview] ?? null) : null);
const tick     = $derived(Math.round(kinetic.transport.playheadTick));
const duration = $derived(Math.max(1, kinetic.transport.totalDuration));
const hasClipActions = $derived(!!instance && CLIP_NODES.includes(instance.nodeId));

const defLabel = d => d?.labelKey ? t(d.labelKey) : d?.label ?? d?.id ?? '';
const defHint = d => d?.hintKey ? t(d.hintKey) : d?.hint ?? '';
const paramLabel = p => p?.labelKey ? t(p.labelKey) : p?.label ?? '';
const paramHint = p => p?.hintKey ? t(p.hintKey) : p?.hint ?? '';

const outputTargetOptions = $derived([
    { value: 'canvas', label: t('kinetic.param.output.target.option.canvas') },
    ...kinetic.devices.map(d => ({ value: d.id, label: d.isPrimary ? t('kinetic.device.primarySuffix', { name: d.instanceNo }) : d.instanceNo })),
]);

function sameValue(a, b) {
    return a === b || (typeof a === 'object' && a !== null && JSON.stringify(a) === JSON.stringify(b));
}

function isParamVisible(param) {
    if (!param?.showWhen) return true;
    const conditions = Array.isArray(param.showWhen) ? param.showWhen : [param.showWhen];
    return conditions.every(condition => {
        if (typeof condition === 'function') return condition(instance.params, instance);
        if (typeof condition === 'string') return Boolean(instance.params?.[condition]);
        if (!condition || typeof condition !== 'object') return true;
        const actual = instance.params?.[condition.key] ?? def?.params?.[condition.key]?.default;
        if ('equals' in condition) return actual === condition.equals;
        if ('notEquals' in condition) return actual !== condition.notEquals;
        if ('includes' in condition) {
            return Array.isArray(condition.includes) ? condition.includes.includes(actual) : actual === condition.includes;
        }
        if ('truthy' in condition) return Boolean(actual) === condition.truthy;
        return Boolean(actual);
    });
}

// one object per visible param, with everything the template needs resolved
const paramRows = $derived.by(() => {
    if (!instance || !def) return [];
    const rows = [];
    let lastSection = null;

    for (const [key, p] of Object.entries(def.params ?? {})) {
        if (!isParamVisible(p)) continue;

        const lane        = instance.automation?.[key] ?? [];
        const animatable  = p.animatable === true && ANIMATABLE_TYPES.includes(p.type);
        const animated    = animatable && lane.length > 0;
        const staticValue = instance.params?.[key] ?? p.default;

        let state = 'off';
        let value = staticValue;
        let prevKey = null, nextKey = null, curveKey = null;

        if (animated) {
            value = sampleAutomationLane(lane, tick, staticValue);
            const onKey = lane.find(pt => pt.tick === tick) ?? null;
            prevKey = lane.findLast(pt => pt.tick < tick) ?? null;
            nextKey = lane.find(pt => pt.tick > tick) ?? null;
            state = onKey ? 'keyAtPlayhead' : 'animatedNoKeyHere';
            curveKey = onKey ?? prevKey;
        }

        const sectionId = p.sectionKey ?? p.section ?? null;
        rows.push({
            key, p, value, lane, animatable, animated, state,
            prevKey, nextKey, curveKey,
            stacked: STACKED_TYPES.includes(p.type),
            isDefault: sameValue(staticValue, p.default),
            section: sectionId && sectionId !== lastSection ? sectionId : null,
            sectionKey: sectionId && sectionId !== lastSection ? (p.sectionKey ?? null) : null,
            label: paramLabel(p),
            hint: paramHint(p),
        });
        if (sectionId) lastSection = sectionId;
    }
    return rows;
});

const hasParams = $derived(paramRows.length > 0);

// group rows by their descriptor section so each module renders as one card
const paramGroups = $derived.by(() => {
    const groups = [];
    let current = { title: null, titleKey: null, rows: [] };
    for (const row of paramRows) {
        if (row.section) {
            if (current.rows.length) groups.push(current);
            current = { title: row.sectionKey ? null : row.section, titleKey: row.sectionKey, rows: [] };
        }
        current.rows.push(row);
    }
    if (current.rows.length) groups.push(current);
    return groups;
});

// rename

let renaming    = $state(false);
let renameDraft = $state('');
let renameInput = $state(null);

function startRename() {
    if (!instance) return;
    renameDraft = instance.label || defLabel(def) || '';
    renaming = true;
    queueMicrotask(() => renameInput?.focus());
}
function commitRename() {
    if (!renaming) return;
    renaming = false;
    if (instance) renameNode(instance.instanceId, renameDraft.trim());
}
function onRenameKeydown(e) {
    if (e.key === 'Enter') commitRename();
    if (e.key === 'Escape') renaming = false;
}

onMount(() => {
    const handler = id => { if (instance?.instanceId === id) startRename(); };
    registerRenameRequestHandler(handler);
    return () => unregisterRenameRequestHandler(handler);
});

// two-step delete

let confirmingDelete = $state(false);
let deleteTimer = null;

function disarmDelete() {
    clearTimeout(deleteTimer);
    confirmingDelete = false;
}
function onDeleteClick() {
    if (!instance) return;
    if (!confirmingDelete) {
        confirmingDelete = true;
        clearTimeout(deleteTimer);
        deleteTimer = setTimeout(disarmDelete, DELETE_CONFIRM_MS);
        return;
    }
    disarmDelete();
    removeNode(instance.instanceId);
}

// remember scroll position per node and restore it when switching selection
let inspectorEl = $state(null);
const inspectorScroll = new Map();
let activeScrollId = null;

function onInspectorScroll() {
    if (!activeScrollId || !inspectorEl) return;
    inspectorScroll.set(activeScrollId, inspectorEl.scrollTop);
}

// leave rename and delete-confirm state when the selection changes
let lastInstanceId = null;
$effect(() => {
    const id = instance?.instanceId ?? null;
    if (id !== lastInstanceId) {
        lastInstanceId = id;
        renaming = false;
        disarmDelete();
        activeScrollId = id;
        if (inspectorEl) inspectorEl.scrollTop = id ? (inspectorScroll.get(id) ?? 0) : 0;
    }
});

onDestroy(() => clearTimeout(deleteTimer));

// active range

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
    if (instance && hasRange) setTimeRange(instance.instanceId, draftStart, draftEnd);
}

// param edits

// animated params are keyed at the playhead; static params write straight through
function commitNumeric(row, v) {
    if (!instance || !Number.isFinite(v)) return;
    if (row.animated) addAutoPoint(instance.instanceId, row.key, tick, v);
    else setParam(instance.instanceId, row.key, v);
}
function commitStatic(row, v) {
    if (instance) setParam(instance.instanceId, row.key, v);
}

function toggleKeyframe(row) {
    if (!instance) return;
    if (row.state === 'keyAtPlayhead') removeAutoPoints(instance.instanceId, row.key, [tick]);
    else addAutoPoint(instance.instanceId, row.key, tick, row.value);
}

function setCurve(paramKey, tickOfKey, interp) {
    if (instance) updateAutoPoint(instance.instanceId, paramKey, tickOfKey, { interp });
}

// reset to default; for animated params this also clears the keys, as one undo step
function resetParam(row) {
    if (!instance) return;
    runKineticBatch(() => {
        if (row.animated) removeAutoPoints(instance.instanceId, row.key, row.lane.map(pt => pt.tick));
        setParam(instance.instanceId, row.key, structuredClone(row.p.default));
    });
}

// clip actions

let baking = $state(false);

async function handleRebake() {
    if (!instance || baking) return;
    baking = true;
    await new Promise(requestAnimationFrame);
    try {
        const r = rebakeComposite(instance.instanceId, { palette: editor.palette, devices: kinetic.devices }, {});
        if (!r.ok) showToast(r.reason ?? t('toasts.kinetic.bakeFailed'), 'error');
    } finally {
        baking = false;
    }
}

function handleUnbake() {
    if (instance) unbakeComposite(instance.instanceId);
}

function handleConvertClip() {
    if (!instance) return;
    const r = convertClipToNote(instance.instanceId);
    if (!r.ok) { showToast(r.reason, 'error'); return; }
    if (r.hadAutomation) showToast(t('toasts.kinetic.automationDropped'), 'warning', 5000);
    else if (r.dropped) showToast(t('toasts.kinetic.droppedEvents', { count: r.dropped }), 'info', 4000);
    openNoteEditor(r.instanceId ?? instance.instanceId);
}

function handleBakedNoteEditor() {
    if (!instance) return;
    if (!instance.bakedCache) {
        showToast(t('toasts.kinetic.bakeFailed'), 'error');
        return;
    }
    const { pattern } = bakeCacheToPattern(instance.bakedCache, editor.palette);
    const r = convertBakeToNote(instance.instanceId, pattern);
    if (!r.ok) { showToast(r.reason ?? t('toasts.kinetic.invalidPattern'), 'error'); return; }
    openNoteEditor(r.instanceId ?? instance.instanceId);
}
</script>

<div class="insp" bind:this={inspectorEl} onscroll={onInspectorScroll}>
{#if instance && def}

<header class="head" style="--node-category-color:{def.color ?? 'var(--color-accent)'}; --node-category-glow: {def.glowColor ?? def.color ?? 'var(--color-accent)'};">
    <span class="head-mark" aria-hidden="true"></span>

    <div class="head-text">
        {#if renaming}
            <input
                class="al-text-input head-rename"
                bind:this={renameInput}
                aria-label={t('studio.inspector.nodeNameAria')}
                bind:value={renameDraft}
                onblur={commitRename}
                onkeydown={onRenameKeydown}
            />
        {:else}
            <button
                class="head-title"
                ondblclick={startRename}
                onkeydown={e => { if (e.key === 'F2') startRename(); }}
                title={t('studio.inspector.renameTitle')}
            >{instance.label || defLabel(def)}</button>
        {/if}
        <span class="head-category" style="--node-category-color:{def.color ?? 'var(--color-accent)'}">
            {def.subcategory ? t('studio.inspector.categorySub', { category: t('kinetic.category.' + def.category), subcategory: t('kinetic.subcategory.' + def.subcategory) }) : t('studio.inspector.categoryOnly', { category: t('kinetic.category.' + def.category) })}
        </span>
    </div>

    <div class="head-actions">
        <button
            type="button"
            class="state-pill"
            class:is-bypassed={!instance.enabled}
            aria-pressed={!instance.enabled}
            onclick={() => toggleNode(instance.instanceId)}
            title={instance.enabled ? t('studio.inspector.liveTitle') : t('studio.inspector.bypassedTitle')}
        >
            <span class="live-dot" aria-hidden="true"></span>
            {instance.enabled ? t('studio.inspector.live') : t('studio.inspector.bypassed')}
        </button>

        <button
            type="button"
            class="al-icon-btn delete-btn {confirmingDelete ? 'is-armed' : ''}"
            onclick={onDeleteClick}
            aria-label={confirmingDelete ? t('studio.inspector.confirmDeleteNode') : t('studio.inspector.deleteNode')}
            title={confirmingDelete ? t('studio.inspector.clickAgainDelete') : t('studio.inspector.deleteNode')}
        >
            {#if confirmingDelete}
                {t('common.delete')}
            {:else}
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 6h11M8 6V4h4v2m2 0-.6 9.5H6.6L6 6m3 3v4m2-4v4" /></svg>
            {/if}
        </button>
    </div>
</header>

{#if defHint(def) || Preview}
<div class="lede">
    {#if defHint(def)}<p>{defHint(def)}</p>{/if}
    {#if Preview}<div class="preview"><Preview params={instance.params} /></div>{/if}
</div>
{/if}

{#if hasClipActions}
<section class="al-group insp-group" aria-labelledby="clip-heading">
    <div class="al-group-head">
        <h3 class="al-group-title" id="clip-heading">{t('studio.inspector.clip')}</h3>
    </div>
    <div class="al-group-body clip-body">

        {#if instance.nodeId === 'composite'}
            <button type="button" class="al-btn al-btn-primary" onclick={() => openComposite(instance.instanceId)}>{t('studio.inspector.openComposite')}</button>
            <div class="clip-row bake-row">
                <span class="bake-state {instance.baked ? 'is-baked' : ''} {baking ? 'is-baking' : ''}">
                    <span class="live-dot" aria-hidden="true"></span>
                    {baking ? t('studio.inspector.baking') : instance.baked ? t('studio.inspector.baked') : t('studio.inspector.notBaked')}
                </span>
                <div class="clip-actions">
                    {#if instance.baked}
                        <button type="button" class="al-btn al-btn-sm" onclick={handleRebake} disabled={baking}>{t('studio.inspector.rebake')}</button>
                        <button type="button" class="al-btn al-btn-sm al-btn-ghost" onclick={handleUnbake}>{t('studio.inspector.unbake')}</button>
                        <button type="button" class="al-btn al-btn-sm" onclick={handleBakedNoteEditor}>{t('studio.inspector.noteEditor')}</button>
                    {:else}
                        <button type="button" class="al-btn al-btn-sm al-btn-blue" onclick={handleRebake} disabled={baking}>{t('studio.inspector.bake')}</button>
                    {/if}
                </div>
            </div>
        {/if}

        {#if instance.nodeId === 'clipImport'}
            <button type="button" class="al-btn al-btn-primary" onclick={handleConvertClip}>{t('studio.inspector.convertToNote')}</button>
        {/if}

        {#if instance.nodeId === 'airbot'}
            <button type="button" class="al-btn al-btn-primary" onclick={() => airbot()?.openFromNode(instance.instanceId)}>{t('studio.inspector.openAirbot')}</button>
        {/if}

    </div>
</section>
{/if}

{#if hasParams}
<div class="param-stack">
    {#each paramGroups as group}
        <section class="al-group insp-group">
            {#if group.title || group.titleKey}
                <div class="al-group-head">
                    <h3 class="al-group-title">{group.titleKey ? t(group.titleKey) : group.title}</h3>
                    <span class="group-count">{group.rows.length}</span>
                </div>
            {/if}
            <div class="al-group-body">
                {#each group.rows as row (row.key)}
                    <ParamRow
                        label={row.label}
                        stacked={row.stacked}
                        isDefault={row.isDefault}
                        animatable={row.animatable}
                        animated={row.animated}
                        keyState={row.state}
                        hint={row.hint}
                        onreset={() => resetParam(row)}
                        onkey={() => toggleKeyframe(row)}
                    >
                        {#if row.p.type === 'knob'}
                            <KnobControl
                                label=""
                                ariaLabel={row.label}
                                value={row.value}
                                min={row.p.min}
                                max={row.p.max}
                                unit={row.p.unit ?? ''}
                                wrap={row.p.wrap ?? false}
                                decimals={row.p.decimals ?? 0}
                                ondragstart={() => pushKineticUndo()}
                                onchange={v => commitNumeric(row, v)}
                            />
                        {:else if row.p.type === 'int' || row.p.type === 'float'}
                            <ScrubField
                                label=""
                                ariaLabel={row.label}
                                value={row.value}
                                min={row.p.min}
                                max={row.p.max}
                                step={row.p.step ?? (row.p.type === 'int' ? 1 : 0.01)}
                                decimals={row.p.type === 'int' ? 0 : (row.p.decimals ?? 2)}
                                unit={row.p.unit ?? ''}
                                defaultValue={row.p.default}
                                ondragstart={() => pushKineticUndo()}
                                onchange={v => commitNumeric(row, v)}
                            />
                        {:else if row.p.type === 'toggle'}
                            <ToggleControl label="" ariaLabel={row.label} value={row.value} onchange={v => commitStatic(row, v)} />
                        {:else if row.p.type === 'select'}
                            <SelectControl
                                label=""
                                ariaLabel={row.label}
                                value={row.value}
                                options={(instance.nodeId === 'output' && row.key === 'target') ? outputTargetOptions : row.p.options}
                                onchange={v => commitStatic(row, v)}
                            />
                        {:else if row.p.type === 'segmented'}
                            <Segmented size="sm" ariaLabel={row.label} value={row.value} options={row.p.options} onchange={v => commitStatic(row, v)} />
                        {:else if row.p.type === 'text'}
                            <TextControl label="" ariaLabel={row.label} value={row.value ?? row.p.default} maxLength={row.p.maxLength ?? 128} onchange={v => commitStatic(row, v)} />
                        {:else if row.p.type === 'colourOrGradient'}
                            <ColourOrGradientControl label="" ariaLabel={row.label} value={row.value} onchange={v => commitStatic(row, v)} />
                        {:else if row.p.type === 'clipImport'}
                            <ClipImportControl label="" value={row.value} onchange={v => commitStatic(row, v)} />
                        {:else if row.p.type === 'splinePoints'}
                            <div class="spline">
                                <span class="al-hint-text">{t('studio.inspector.splinePoints', { count: row.value?.points?.length ?? 0, curveType: row.value?.curveType ?? 'linear' })}</span>
                                <button type="button" class="al-btn al-btn-sm al-btn-primary" onclick={() => openSplineEditor(instance.instanceId)}>{t('studio.inspector.openEditor')}</button>
                            </div>
                        {/if}

                        {#snippet keys()}
                            <KeyStrip
                                instanceId={instance.instanceId}
                                paramKey={row.key}
                                lane={row.lane}
                                tick={tick}
                                duration={duration}
                                min={row.p.min ?? null}
                                max={row.p.max ?? null}
                                prevKey={row.prevKey}
                                nextKey={row.nextKey}
                                curveKey={row.curveKey}
                                onseek={t => seekTo(t)}
                                onsetcurve={(t, interp) => setCurve(row.key, t, interp)}
                            />
                        {/snippet}
                    </ParamRow>
                {/each}
            </div>
        </section>
    {/each}
</div>
{:else}
<p class="al-hint-text no-params">{t('studio.inspector.noParams')}</p>
{/if}

<section class="al-group insp-group range" aria-labelledby="range-heading">
    <div class="al-group-head range-head">
        <div class="range-text">
            <h3 class="al-group-title" id="range-heading">{t('studio.inspector.activeRange')}</h3>
            <span class="range-sub">{hasRange ? t('studio.inspector.runsInWindow') : t('studio.inspector.runsWhole')}</span>
        </div>
        <label class="al-toggle-wrap">
            <input type="checkbox" checked={hasRange} onchange={toggleRange} aria-label={t('studio.inspector.limitRangeAria')} />
            <span class="al-dim">{hasRange ? t('studio.inspector.limited') : t('studio.inspector.always')}</span>
        </label>
    </div>
    {#if hasRange}
        <div class="al-group-body range-inputs">
            <label class="range-field">
                <span class="al-label">{t('studio.inspector.start')}</span>
                <ScrubField label="" ariaLabel={t('studio.inspector.rangeStartAria')} value={draftStart} min={0} step={1} decimals={0} onchange={v => { draftStart = v; commitRange(); }} />
            </label>
            <label class="range-field">
                <span class="al-label">{t('studio.inspector.end')}</span>
                <ScrubField label="" ariaLabel={t('studio.inspector.rangeEndAria')} value={draftEnd} min={0} step={1} decimals={0} onchange={v => { draftEnd = v; commitRange(); }} />
            </label>
        </div>
    {/if}
</section>

{:else}

<div class="empty">
    <div class="empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="7" height="5" rx="1.5"/><rect x="13.5" y="14.5" width="7" height="5" rx="1.5"/><path d="M10.5 7h3.5a2 2 0 0 1 2 2v5.5"/></svg>
    </div>
    <h3 class="empty-title">{t('studio.inspector.noNodeSelected')}</h3>
    <p class="al-hint-text">{t('studio.inspector.emptyHint')}</p>
    <p class="empty-kbd"><kbd>{t('studio.inspector.doubleClick')}</kbd> {t('studio.inspector.emptyKbdRest')}</p>
</div>

{/if}
</div>

<style>

.insp {
    display:        flex;
    flex:           1 1 auto;
    flex-direction: column;
    gap:            var(--space-3);
    min-height:     0;
    overflow-y:     auto;
    padding:        0 var(--space-3) var(--space-5);
}
/* the scroll port must not squeeze its children — groups keep their height */
.insp > * { flex: 0 0 auto; }

/* identity header */

.head {
    position: sticky;
    top: 0;
    z-index: 3;
    isolation: isolate;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0 calc(-1 * var(--space-3));
    padding: var(--space-3);
    border-bottom: 1px solid var(--color-border);
    background: transparent;
    backdrop-filter: blur(14px) saturate(1.3);
    -webkit-backdrop-filter: blur(14px) saturate(1.3);
}
.head::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background: var(--node-category-color);
    -webkit-mask-image: linear-gradient(to bottom, rgb(0 0 0 / 50%), transparent);
    mask-image: linear-gradient(to bottom, rgb(0 0 0 / 50%), transparent);
}
.head-mark {
    width:         4px;
    height:        34px;
    flex:          0 0 auto;
    border-radius: var(--radius-full);
    background:    var(--node-category-color);
    box-shadow:    0 0 10px color-mix(in srgb, var(--node-category-glow) 55%, transparent);
}
.head-text { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.head-title {
    align-self:    flex-start;
    max-width:     100%;
    padding:       0;
    margin:        0;
    background:    none;
    border:        0;
    font:          inherit;
    font-size:     var(--font-size-lg);
    font-weight:   var(--font-weight-semibold);
    letter-spacing: -0.02em;
    color:         var(--color-text);
    cursor:        text;
    text-align:    left;
    overflow:      hidden;
    text-overflow: ellipsis;
    white-space:   nowrap;
}
.head-title:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 3px; border-radius: var(--radius-xs); }
.head-rename { height: 28px; font-size: var(--font-size-md); font-weight: var(--font-weight-semibold); }
.head-category {
    display:     inline-flex;
    align-items: center;
    gap:         5px;
    width:       fit-content;
    color:       var(--color-text-dim);
    font-size:   var(--font-size-xs);
    line-height: 1.2;
}
.category-dot { width: 5px; height: 5px; flex: 0 0 auto; border-radius: 50%; background: var(--node-category-color); }

.head-actions { display: inline-flex; align-items: center; gap: var(--space-1); flex-shrink: 0; }

.state-pill {
    display:         inline-flex;
    align-items:     center;
    justify-content: center;
    gap:             6px;
    height:          26px;
    padding:         0 var(--space-2);
    border:          1px solid var(--color-success-border);
    border-radius:   var(--radius-sm);
    background:      var(--color-success-subtle);
    color:           var(--color-success);
    font:            inherit;
    font-size:       var(--font-size-xs);
    font-weight:     var(--font-weight-medium);
    cursor:          pointer;
    white-space:     nowrap;
    transition:      background var(--duration-fast) var(--ease-smooth),
                     border-color var(--duration-fast) var(--ease-smooth),
                     color var(--duration-fast) var(--ease-smooth);
}
.state-pill:hover { background: var(--color-success-glow); }
.state-pill.is-bypassed {
    border-color: var(--color-warning-border);
    background:   var(--color-warning-subtle);
    color:        var(--color-warning);
}
.state-pill.is-bypassed:hover { background: var(--color-warning-glow); }
.state-pill:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

.live-dot { width: 6px; height: 6px; border-radius: var(--radius-full); flex-shrink: 0; background: currentColor; }
.state-pill .live-dot { box-shadow: 0 0 8px currentColor; }

.delete-btn { width: 26px; height: 26px; }
.delete-btn svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
.delete-btn.is-armed {
    width:        auto;
    padding:      0 var(--space-2);
    border-color: var(--color-danger-border);
    background:   var(--color-danger-subtle);
    color:        var(--color-danger);
    font-size:    var(--font-size-xs);
    font-weight:  var(--font-weight-medium);
}

/* description */

.lede p {
    border:        1px solid var(--color-border);
    border-radius: var(--radius-md);
    background:    var(--color-surface-0);
    padding:       var(--space-2) var(--space-3);
    font-size:     var(--font-size-xs);
    line-height:   var(--line-height-base);
    color:         var(--color-text-secondary);
}
.preview { margin-top: var(--space-3); }

/* grouped modules */

.param-stack { display: flex; flex-direction: column; gap: var(--space-2); }
.insp-group { }
.group-count {
    font-size:            var(--font-size-2xs);
    color:                var(--color-text-dim);
    font-variant-numeric: tabular-nums;
}

/* clip */

.clip-body { display: flex; flex-direction: column; gap: var(--space-2); padding-block: var(--space-3); }
.clip-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
.clip-actions { display: flex; gap: var(--space-1); flex-wrap: wrap; }

.bake-state {
    display:     inline-flex;
    align-items: center;
    gap:         var(--space-2);
    font-size:   var(--font-size-xs);
    color:       var(--color-text-dim);
}
.bake-state.is-baked { color: var(--color-text-secondary); }
.bake-state.is-baked .live-dot { background: var(--color-success); box-shadow: var(--glow-success); }
.bake-state.is-baking { color: var(--color-accent-text); }
.bake-state.is-baking .live-dot { background: var(--color-accent); box-shadow: var(--glow-accent); }

/* spline summary */

.spline { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); width: 100%; }

/* active range */

.no-params { padding: var(--space-2) 0; }
.range-head { gap: var(--space-3); }
.range-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.range-sub { font-size: var(--font-size-2xs); color: var(--color-text-dim); line-height: 1.3; }
.range-inputs { display: flex; gap: var(--space-3); padding-block: var(--space-2) var(--space-3); }
.range-field { display: flex; flex-direction: column; gap: var(--space-1); flex: 1; min-width: 0; }
.range-field .al-label { margin: 0; }

/* empty state */

.empty { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2); padding: var(--space-5) var(--space-1); }
.empty-icon {
    display:         grid;
    place-items:     center;
    width:           38px;
    height:          38px;
    margin-bottom:   var(--space-1);
    border:          1px solid var(--color-border);
    border-radius:   var(--radius-md);
    background:      var(--color-surface-0);
    color:           var(--color-text-dim);
}
.empty-icon svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
.empty-title { font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); letter-spacing: -0.01em; color: var(--color-text); }
.empty .al-hint-text { max-width: 30ch; line-height: var(--line-height-base); }
.empty-kbd { font-size: var(--font-size-xs); color: var(--color-text-dim); }
.empty-kbd kbd {
    display:         inline-block;
    padding:         1px 5px;
    border:          1px solid var(--color-border-bright);
    border-radius:   var(--radius-xs);
    background:      var(--color-surface-1);
    box-shadow:      var(--shadow-btn);
    font-family:     inherit;
    font-size:       var(--font-size-2xs);
    color:           var(--color-text-secondary);
}

@media (max-width: 320px) {
    .head { flex-wrap: wrap; }
    .head-actions { width: 100%; justify-content: flex-end; }
}
</style>
