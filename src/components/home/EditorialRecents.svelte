<!-- src/components/home/EditorialRecents.svelte -->
<script>
import { onMount } from 'svelte';
import { projects, togglePinRecent, removeRecent } from '../../stores/projects.svelte.js';
import { pathExists } from '../../lib/aerolux/project-io.js';
import { t } from '../../stores/locale.svelte.js';
import RecentRow, { relativeTime } from './RecentRow.svelte';

let {
    onOpenRecent,
    onPreviewProject = null,
    previewProject = null,
    previewPath = null,
} = $props();

let altHeld = $state(false);
let missingPaths = $state(new Set());

onMount(() => {
    const onKeyChange = (e) => { altHeld = e.altKey; };
    const onBlur = () => { altHeld = false; };
    window.addEventListener('keydown', onKeyChange);
    window.addEventListener('keyup', onKeyChange);
    window.addEventListener('blur', onBlur);
    return () => {
        window.removeEventListener('keydown', onKeyChange);
        window.removeEventListener('keyup', onKeyChange);
        window.removeEventListener('blur', onBlur);
    };
});

onMount(async () => {
    const checks = await Promise.all(
        projects.recents.map(async r => [r.path, await pathExists(r.path)])
    );
    missingPaths = new Set(checks.filter(([, exists]) => !exists).map(([path]) => path));
});

const sortedRecents = $derived.by(() => {
    const field = altHeld ? 'modifiedAt' : 'lastOpenedAt';
    return [...projects.recents].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b[field] ?? 0) - (a[field] ?? 0);
    });
});

const activeRecent = $derived.by(() => {
    if (previewPath) {
        const found = sortedRecents.find(r => r.path === previewPath);
        if (found) return found;
    }
    return sortedRecents[0] ?? null;
});
const activeMissing = $derived(activeRecent ? missingPaths.has(activeRecent.path) : false);
const activeEnv = $derived(
    previewProject && activeRecent && activeRecent.path === previewPath ? previewProject : null
);
const isPreviewing = $derived(!!previewPath && activeRecent?.path === previewPath);
const activeIndex = $derived(
    activeRecent ? sortedRecents.findIndex(r => r.path === activeRecent.path) + 1 : 0
);

function pad2(n) {
    return String(n).padStart(2, '0');
}

const KINETIC_CATEGORY_COLOR = {
    generator: 'hsl(270,65%,60%)', shape: 'hsl(270,65%,60%)', transform: 'hsl(210,70%,55%)',
    colour: 'hsl(38,80%,58%)', temporal: 'hsl(190,65%,50%)', utility: 'hsl(220,20%,55%)',
    modifier: 'hsl(220,85%,66%)', simulation: 'hsl(150,55%,50%)',
};

const mini = $derived(activeEnv?.miniature ?? null);
const miniHasK = $derived((mini?.kinetic?.nodes?.length ?? 0) > 0);
const miniHasV = $derived(
    (mini?.velocity?.stops?.length ?? 0) > 0 || (mini?.velocity?.entries?.length ?? 0) > 0
);
const miniGradStops = $derived.by(() => {
    const v = mini?.velocity;
    if (!v) return [];
    if (v.stops?.length) return v.stops.map(s => [s.pos, s.hex]);
    return (v.entries ?? []).map((hex, i, arr) => [arr.length > 1 ? i / (arr.length - 1) : 0, hex]);
});

const MINI_VB_W = 320;
const MINI_VB_H = 96;
const MINI_INSET = 18;
const MINI_NODE_W = 26;
const MINI_NODE_H = 12;

const miniGraph = $derived.by(() => {
    const k = mini?.kinetic;
    if (!k?.nodes?.length) return null;

    const boxW = MINI_VB_W - MINI_INSET * 2;
    const ky0 = miniHasV ? 8 : 10;
    const kh = miniHasV ? 46 : 76;
    const points = k.nodes;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of points) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const spanX = Math.max(0, maxX - minX);
    const spanY = Math.max(0, maxY - minY);
    const availW = Math.max(1, boxW - MINI_NODE_W);
    const availH = Math.max(1, kh - MINI_NODE_H);
    let scale;
    if (spanX > 1e-6 && spanY > 1e-6) scale = Math.min(availW / spanX, availH / spanY);
    else if (spanX > 1e-6) scale = availW / spanX;
    else if (spanY > 1e-6) scale = availH / spanY;
    else scale = 1;
    scale = Math.min(scale, 1.6);

    const cx = MINI_INSET + boxW / 2;
    const cy = ky0 + kh / 2;
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const px = (x) => cx + (x - midX) * scale;
    const py = (y) => cy + (y - midY) * scale;

    const byId = new Map();
    const nodes = k.nodes.map((n) => {
        const node = { id: n.id, x: px(n.x), y: py(n.y), category: n.category };
        if (n.id != null) byId.set(n.id, node);
        return node;
    });
    const wires = [];
    for (const w of k.wires ?? []) {
        const a = byId.get(w.fromId);
        const b = byId.get(w.toId);
        if (!a || !b) continue;
        const dir = b.x >= a.x ? 1 : -1;
        const x1 = a.x + dir * MINI_NODE_W / 2;
        const x2 = b.x - dir * MINI_NODE_W / 2;
        const mx = (x1 + x2) / 2;
        wires.push(`M${x1.toFixed(1)},${a.y.toFixed(1)} C${mx.toFixed(1)},${a.y.toFixed(1)} ${mx.toFixed(1)},${b.y.toFixed(1)} ${x2.toFixed(1)},${b.y.toFixed(1)}`);
    }

    return { nodes, wires };
});

const typeLabel = { velocity: 'Velocity', kinetic: 'Kinetic' };
const typeMark = { velocity: 'V', kinetic: 'K' };

function stamp(recent) {
    if (!recent) return '';
    const ts = altHeld ? recent.modifiedAt : recent.lastOpenedAt;
    return altHeld
        ? t('home.modifiedStamp', { time: relativeTime(ts) })
        : t('home.openedStamp', { time: relativeTime(ts) });
}

function handlePin(e, path) {
    if (e) { e.stopPropagation(); e.preventDefault(); }
    togglePinRecent(path);
}

function handleRemove(e, path) {
    if (e) { e.stopPropagation(); e.preventDefault(); }
    removeRecent(path);
}

function focusRecent(recent, missing) {
    if (!missing) onPreviewProject?.(recent);
}

function blurRecent(recent, missing, e) {
    if (missing) return;
    if (e?.currentTarget && e.currentTarget.contains(e.relatedTarget)) return;
    onPreviewProject?.(null);
}

function featureEnter() {
    if (activeRecent && !activeMissing) onPreviewProject?.(activeRecent);
}

function featureLeave(e) {
    if (e?.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
    if (!activeMissing) onPreviewProject?.(null);
}

function openActive() {
    if (activeRecent && !activeMissing) onOpenRecent(activeRecent);
}

const PAD_COLS = 12;
const PAD_ROWS = 4;
const PAD_CELLS = Array.from({ length: PAD_COLS * PAD_ROWS }, (_, i) => i);

function padTone(i) {
    const h = ((i * 2654435761) >>> 0) % 997;
    return h / 997;
}

function parseBands(dataUri) {
    if (!dataUri) return [];
    const marker = 'data:image/svg+xml;base64,';
    try {
        let svg;
        if (dataUri.startsWith(marker)) svg = atob(dataUri.slice(marker.length));
        else if (dataUri.startsWith('data:image/svg+xml')) svg = decodeURIComponent(dataUri.slice(dataUri.indexOf(',') + 1));
        else return [];
        const bands = [];
        for (const m of svg.matchAll(/<rect([^>]*?)\/>/g)) {
            const attrs = m[1];
            const x = parseFloat(attrs.match(/\bx="([\d.-]+)"/)?.[1] ?? '0');
            const w = parseFloat(attrs.match(/\bwidth="([\d.-]+)"/)?.[1] ?? '0');
            const fill = attrs.match(/\bfill="([^"]+)"/)?.[1];
            if (fill && w > 0 && w < 300) bands.push({ x, w, fill });
        }
        return bands;
    } catch {
        return [];
    }
}

function bandColour(bands, frac) {
    if (!bands.length) return 'var(--color-surface-2)';
    const x = frac * 320;
    const band = bands.find(b => x >= b.x && x < b.x + b.w) ?? bands[bands.length - 1];
    return band.fill;
}

function spectrum(env) {
    if (!env?.swatches?.length) return '';
    const n = env.swatches.length;
    return env.swatches
        .map((c, i) => `${c} ${Math.round((i / n) * 100)}% ${Math.round(((i + 1) / n) * 100)}%`)
        .join(', ');
}
</script>

<div class="edrec">
    <div class="edrec-head">
        <span class="edrec-title">{t('home.recentsTitle')}</span>
        <span class="edrec-rule" aria-hidden="true"></span>
        <span class="edrec-hint">{t('home.recentsHint')}</span>
        <span class="edrec-count">{pad2(sortedRecents.length)}</span>
    </div>

    {#if !sortedRecents.length}
        <div class="edrec-empty">
            <strong>{t('home.recentsEmptyTitle')}</strong>
            <p>{t('home.recentsEmptyBody')}</p>
        </div>
    {:else}
        <figure
            class="edrec-figure"
            class:is-missing={activeMissing}
            onmouseenter={featureEnter}
            onmouseleave={featureLeave}
        >
            <div class="edrec-media">
                {#key activeRecent?.path}
                    <div class="edrec-media-inner" aria-hidden="true">
                        {#if mini && (miniHasK || miniHasV)}
                            <svg class="edrec-mini" viewBox="0 0 {MINI_VB_W} {MINI_VB_H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
                                <defs>
                                    <linearGradient id="edrec-mini-grad" x1="0" y1="0" x2="1" y2="0">
                                        {#each miniGradStops as [off, col]}
                                            <stop offset={off} stop-color={col} />
                                        {/each}
                                    </linearGradient>
                                </defs>
                                {#if miniHasK && miniGraph}
                                    {#each miniGraph.wires as d, i}
                                        <path d={d} pathLength="1"
                                            class="edrec-mini-wire" style="animation-delay:{Math.min(i, 12) * 40}ms" />
                                    {/each}
                                    {#each miniGraph.nodes as n, i}
                                        <rect x={n.x - MINI_NODE_W / 2} y={n.y - MINI_NODE_H / 2}
                                            width={MINI_NODE_W} height={MINI_NODE_H} rx="3"
                                            fill={KINETIC_CATEGORY_COLOR[n.category] ?? 'hsl(220,20%,55%)'}
                                            class="edrec-mini-node" style="animation-delay:{110 + Math.min(i, 12) * 24}ms" />
                                    {/each}
                                {/if}
                                {#if miniHasV}
                                    {@const gy = miniHasK ? 70 : 34}
                                    {@const gh = miniHasK ? 16 : 24}
                                    <rect x={MINI_INSET} y={gy} width={MINI_VB_W - MINI_INSET * 2} height={gh} rx="3"
                                        fill="url(#edrec-mini-grad)" class="edrec-mini-gradbar" />
                                    {#each mini.velocity.stops as s, i}
                                        {@const sx = MINI_INSET + s.pos * (MINI_VB_W - MINI_INSET * 2)}
                                        <polygon points="{sx - 4},{gy - 8} {sx + 4},{gy - 8} {sx},{gy - 1}"
                                            fill={s.hex} stroke="rgba(255,255,255,0.65)" stroke-width="0.8"
                                            class="edrec-mini-stop" style="animation-delay:{160 + i * 40}ms" />
                                    {/each}
                                {/if}
                            </svg>
                        {:else if activeRecent?.thumbnail}
                            {@const bands = parseBands(activeRecent.thumbnail)}
                            <div class="edrec-pads" aria-hidden="true">
                                {#each PAD_CELLS as cell}
                                    {@const cellCol = cell % PAD_COLS}
                                    {@const cellRow = Math.floor(cell / PAD_COLS)}
                                    {@const shiftedCol = (cellCol + cellRow * 0.55) % PAD_COLS}
                                    <span
                                        class="edrec-pads-solid"
                                        style="background:{bandColour(bands, (shiftedCol + 0.5) / PAD_COLS)};opacity:{(0.55 + padTone(cell) * 0.45).toFixed(2)};filter:brightness({(0.75 + padTone(cell) * 0.85).toFixed(2)}) saturate(1.08);"
                                    ></span>
                                {/each}
                            </div>
                        {:else if activeEnv}
                            <div class="edrec-pads" aria-hidden="true">
                                {#each PAD_CELLS as cell}
                                    <span
                                        class="edrec-pads-solid"
                                        style="background:{activeEnv.swatches?.[cell % (activeEnv.swatches?.length || 1)] ?? 'var(--color-accent)'};opacity:{(0.45 + padTone(cell) * 0.55).toFixed(2)};"
                                    ></span>
                                {/each}
                            </div>
                        {:else}
                            <div class="edrec-media-plain">
                                <span>{typeMark[activeRecent?.activeEditor] ?? '◇'}</span>
                            </div>
                        {/if}
                    </div>
                {/key}
                <div class="edrec-scrim" aria-hidden="true"></div>
                <div class="edrec-overlay">
                    <div class="edrec-cap-top">
                        <span class="edrec-type">
                            {typeLabel[activeRecent?.activeEditor] ?? activeRecent?.activeEditor}
                        </span>
                        {#if activeRecent?.pinned}<span class="edrec-pinmark">{t('home.pinned')}</span>{/if}
                        <span class="edrec-index">{pad2(activeIndex)}<em>/{pad2(sortedRecents.length)}</em></span>
                    </div>

                {#key activeRecent?.path}
                    <div class="edrec-capswap">
                        <h2 class="edrec-name" title={activeRecent?.name}>{activeRecent?.name}</h2>

                        <p class="edrec-meta">
                            <span>{stamp(activeRecent)}</span>
                            {#if activeEnv}
                                {#if activeEnv.nodeCount > 0}<span class="edrec-sep">·</span><span>{t('home.nodeCount', { count: activeEnv.nodeCount })}</span>{/if}
                                {#if activeEnv.deviceCount > 0}<span class="edrec-sep">·</span><span>{t('home.deviceCount', { count: activeEnv.deviceCount })}</span>{/if}
                                {#if activeEnv.wireCount > 0}<span class="edrec-sep">·</span><span>{t('home.wireCount', { count: activeEnv.wireCount })}</span>{/if}
                            {:else if activeMissing}
                                <span class="edrec-sep">·</span><span class="edrec-missing-text">{t('home.fileNotFound')}</span>
                            {/if}
                        </p>
                    </div>
                {/key}
                </div>
                {#if !miniHasV}
                    <div class="edrec-spectrum-strip" aria-hidden="true">
                        {#each activeEnv?.swatches ?? [] as swatch}
                            <span style="background:{swatch}"></span>
                        {/each}
                    </div>
                {/if}
            </div>

                <div class="edrec-actions">
                    <button
                        class="al-btn al-btn-sm edrec-open"
                        type="button"
                        onclick={openActive}
                        disabled={activeMissing}
                    >
                        <span class="edrec-open-name">{activeMissing ? t('home.projectMissing') : t('home.openProjectNamed', { name: activeRecent.name })}</span>
                        <span class="edrec-open-arrow" aria-hidden="true">↗</span>
                    </button>
                    <span class="edrec-actions-spacer"></span>
                    <button
                        class="al-icon-btn edrec-icon {activeRecent?.pinned ? 'edrec-pinned' : ''}"
                        type="button"
                        onclick={(e) => handlePin(e, activeRecent.path)}
                        title={activeRecent?.pinned ? t('home.unpin') : t('home.pin')}
                        aria-label={activeRecent?.pinned ? t('home.unpinProjectAria') : t('home.pinProjectAria')}
                    ><span class="edrec-pin-glyph" aria-hidden="true">✦</span></button>
                    <button
                        class="al-icon-btn edrec-icon"
                        type="button"
                        onclick={(e) => handleRemove(e, activeRecent.path)}
                        title={t('home.removeFromRecents')}
                        aria-label={t('home.removeFromRecents')}
                    >✕</button>
                </div>
        </figure>

        <div class="edrec-list" role="list" aria-label={t('home.recentsIndexAria')}>
            {#each sortedRecents as recent, i (recent.path)}
                {@const missing = missingPaths.has(recent.path)}
                {@const active = activeRecent?.path === recent.path}
                <RecentRow
                    {recent}
                    index={i}
                    {active}
                    {missing}
                    {altHeld}
                    onclick={() => !missing && onOpenRecent(recent)}
                    onmouseenter={() => focusRecent(recent, missing)}
                    onmouseleave={(e) => blurRecent(recent, missing, e)}
                    onfocus={() => focusRecent(recent, missing)}
                    onblur={(e) => blurRecent(recent, missing, e)}
                />
            {/each}
        </div>
    {/if}
</div>

<style>
.edrec {
    display: flex;
    flex-direction: column;
    gap: 14px;
    flex: 1;
    min-height: 0;
    height: 100%;
}

/* section head */
.edrec-head {
    display: flex;
    align-items: baseline;
    gap: 12px;
    font-family: 'Syne', monospace;
    font-size: 10px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--color-text-secondary);
}
.edrec-title { white-space: nowrap; }
.edrec-rule {
    flex: 1;
    height: 1px;
    background: var(--color-border-bright);
    transform: translateY(-3px);
    transform-origin: left center;
    animation: edrec-rule-in 460ms var(--ease-out) 120ms both;
}
@keyframes edrec-rule-in {
    from { opacity: 0; transform: translateY(-3px) scaleX(0); }
    to { opacity: 1; transform: translateY(-3px) scaleX(1); }
}
.edrec-hint {
    letter-spacing: 0.04em;
    text-transform: none;
    color: var(--color-text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.edrec-count { color: var(--color-text); }

/* empty state */
.edrec-empty {
    padding: 22px 4px;
    border-top: 1px solid var(--color-border-bright);
    border-bottom: 1px solid var(--color-border-bright);
    color: var(--color-text-secondary);
    font-size: var(--font-size-sm);
}
.edrec-empty strong { display: block; font-weight: var(--font-weight-semibold); margin-bottom: 4px; }
.edrec-empty p { color: var(--color-text-dim); font-size: var(--font-size-xs); }

/* figure + caption */
.edrec-figure {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    transition: opacity var(--duration-base) var(--ease-smooth);
}
.edrec-figure.is-missing { opacity: 0.62; }
.edrec-media {
    position: relative;
    aspect-ratio: 320 / 96;
    overflow: hidden;
    border: 1px solid var(--color-border-bright);
    background: var(--color-surface-1);
}
.edrec-media-inner {
    position: absolute;
    inset: 0;
    animation: edrec-media-in 280ms var(--ease-out) both;
}
@keyframes edrec-media-in {
    from { opacity: 0; transform: scale(1.014); }
    to { opacity: 1; transform: scale(1); }
}
.edrec-scrim {
    position: absolute;
    inset: 0;
    background:
        linear-gradient(180deg, color-mix(in srgb, var(--color-bg-solid) 30%, transparent) 0%, transparent 34%, transparent 55%, color-mix(in srgb, var(--color-bg-solid) 62%, transparent) 100%),
        linear-gradient(90deg, color-mix(in srgb, var(--color-bg-solid) 32%, transparent) 0%, transparent 55%);
    pointer-events: none;
}
.edrec-overlay {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 11px 14px 13px;
    pointer-events: none;
}
/* pad mosaic */
.edrec-pads {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(12, 1fr);
    grid-template-rows: repeat(4, 1fr);
    gap: 3px;
    padding: 3px;
}
.edrec-pads span {
    border-radius: 3px;
    background-size: 1200% 400%;
    background-repeat: no-repeat;
    opacity: var(--pad-op, 0.75);
    filter: brightness(var(--pad-bright, 1)) saturate(1.1);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text) 8%, transparent);
}
.edrec-pads-solid {
    background-size: auto;
    filter: none;
}
/* printed-plate treatment */
.edrec-media::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 0;
    box-shadow:
        inset 0 0 0 1px color-mix(in srgb, var(--color-text) 10%, transparent),
        inset 0 -34px 44px -22px color-mix(in srgb, var(--color-bg-solid) 55%, transparent),
        inset 0 22px 30px -20px color-mix(in srgb, var(--color-bg-solid) 35%, transparent);
    pointer-events: none;
}
.edrec-media-spectrum { position: absolute; inset: 0; }
.edrec-media-plain {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: var(--color-surface-1);
}
.edrec-media-plain span {
    font-family: 'Syne', monospace;
    font-size: 56px;
    color: color-mix(in srgb, var(--color-text) 22%, transparent);
}

/* name/meta crossfade */
.edrec-capswap {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    animation: edrec-cap-in 300ms var(--ease-out) both;
}
@keyframes edrec-cap-in {
    from { opacity: 0; transform: translateY(5px); }
    to { opacity: 1; transform: translateY(0); }
}
.edrec-open-name {
    max-width: 190px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.edrec-cap-top {
    display: flex;
    align-items: baseline;
    gap: 10px;
    font-family: 'Syne', monospace;
    font-size: 9px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--color-text-dim);
}
.edrec-live { color: var(--color-text-secondary); }
.edrec-live::before {
    content: '';
    display: inline-block;
    width: 5px; height: 5px;
    border-radius: 50%;
    background: var(--color-accent);
    margin-right: 6px;
    vertical-align: 1px;
}
.edrec-pinmark { color: var(--color-text-secondary); }
.edrec-index { margin-left: auto; color: var(--color-text-secondary); }
.edrec-index em { font-style: normal; opacity: 0.6; }

.edrec-name {
    margin: 0;
    max-width: 100%;
    font-size: clamp(21px, 1.8vw, 27px);
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.028em;
    line-height: 1.08;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--color-text);
}
.edrec-meta {
    display: flex;
    align-items: baseline;
    gap: 6px;
    margin: 0;
    font-family: 'Syne', monospace;
    font-size: 9.5px;
    letter-spacing: 0.04em;
    color: var(--color-text-dim);
    white-space: nowrap;
    overflow: hidden;
}
.edrec-sep { opacity: 0.5; }
.edrec-missing-text { color: var(--color-danger); }

/* spectrum as the bottom edge */
.edrec-spectrum-strip {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 3px;
    display: flex;
    overflow: hidden;
    z-index: 1;
}
.edrec-spectrum-strip span { flex: 1; }
.edrec-mini {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    animation: edrec-fade-in 220ms var(--ease-out) both;
}
.edrec-mini-wire {
    fill: none;
    stroke: var(--color-text-secondary);
    stroke-width: 1.3;
    opacity: 0.75;
    stroke-dasharray: 1;
    stroke-dashoffset: 0;
    animation: edrec-wire-in 460ms var(--ease-out) both;
}
.edrec-mini-node {
    stroke: color-mix(in srgb, #ffffff 32%, transparent);
    stroke-width: 0.8;
    transform-box: fill-box;
    transform-origin: center;
    animation: edrec-node-in 320ms var(--ease-spring) both;
}
.edrec-mini-gradbar {
    transform-box: fill-box;
    transform-origin: left center;
    animation: edrec-bar-in 380ms var(--ease-out) both;
}
.edrec-mini-stop {
    transform-box: fill-box;
    transform-origin: center;
    animation: edrec-stop-in 280ms var(--ease-spring) both;
}
@keyframes edrec-fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
}
@keyframes edrec-wire-in {
    from { opacity: 0.15; stroke-dashoffset: 1; }
    to { opacity: 0.75; stroke-dashoffset: 0; }
}
@keyframes edrec-node-in {
    from { opacity: 0; transform: scale(0.58); }
    to { opacity: 1; transform: scale(1); }
}
@keyframes edrec-bar-in {
    from { opacity: 0; transform: scaleX(0.86); }
    to { opacity: 1; transform: scaleX(1); }
}
@keyframes edrec-stop-in {
    from { opacity: 0; transform: translateY(-3px) scale(0.6); }
    to { opacity: 1; transform: translateY(0) scale(1); }
}

.edrec-actions {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-top: 4px;
}
.edrec-open { gap: 7px; }
@media (hover: hover) and (pointer: fine) {
    .edrec-open:hover:not(:disabled) .edrec-open-arrow { transform: translate(2px, -2px); }
}
.edrec-open:focus-visible,
.edrec-icon:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}
.edrec-open-arrow {
    font-size: 13px;
    transition: transform var(--duration-fast) var(--ease-smooth);
}
.edrec-actions-spacer { flex: 1; }
.edrec-icon { font-size: 11px; }
.edrec-pinned {
    color: var(--color-text);
    border-color: var(--color-text-secondary);
}
.edrec-pin-glyph { display: inline-block; }
.edrec-pinned .edrec-pin-glyph {
    animation: edrec-pin-pop 360ms var(--ease-spring) both;
}
@keyframes edrec-pin-pop {
    from { opacity: 0; transform: scale(0.6) rotate(-25deg); }
    to { opacity: 1; transform: scale(1) rotate(0deg); }
}

/* index list */
.edrec-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    border-top: 1px solid var(--color-border-bright);
    scrollbar-width: thin;
}

@media (prefers-reduced-motion: reduce) {
    .edrec-rule,
    .edrec-media-inner,
    .edrec-capswap,
    .edrec-mini,
    .edrec-mini-wire,
    .edrec-mini-node,
    .edrec-mini-gradbar,
    .edrec-mini-stop,
    .edrec-pinned .edrec-pin-glyph { animation: none; }
    .edrec-open-arrow, .edrec-figure { transition: none; }
    .edrec-open:hover .edrec-open-arrow { transform: none; }
}
/* reduced motion level */
:global(body.motion-reduced) .edrec-media-inner,
:global(body.motion-reduced) .edrec-capswap {
    animation: edrec-fade-in 180ms linear both;
}
:global(body.motion-reduced) .edrec-rule {
    animation-name: edrec-fade-in;
    animation-duration: 220ms;
    animation-delay: 0ms;
    animation-timing-function: linear;
}
:global(body.motion-reduced) .edrec-mini-wire,
:global(body.motion-reduced) .edrec-mini-node,
:global(body.motion-reduced) .edrec-mini-gradbar,
:global(body.motion-reduced) .edrec-mini-stop,
:global(body.motion-reduced) .edrec-pinned .edrec-pin-glyph { animation: none; }
:global(body.motion-reduced) .edrec-open:hover .edrec-open-arrow,
:global(body.motion-none) .edrec-open:hover .edrec-open-arrow { transform: none; }
:global(body.motion-none) .edrec-rule,
:global(body.motion-none) .edrec-media-inner,
:global(body.motion-none) .edrec-capswap,
:global(body.motion-none) .edrec-mini,
:global(body.motion-none) .edrec-mini-wire,
:global(body.motion-none) .edrec-mini-node,
:global(body.motion-none) .edrec-mini-gradbar,
:global(body.motion-none) .edrec-mini-stop,
:global(body.motion-none) .edrec-pinned .edrec-pin-glyph { animation: none; }

@media (max-width: 720px) {
    .edrec-hint { display: none; }
}
</style>
