<!-- src/components/studio/SplineMirror.svelte -->
<script>
import { kinetic } from '../../stores/kinetic.svelte.js';
import { DEVICE_FOOTPRINT } from '../../lib/aerolux/kinetic/devicePlacement.js';
import { computeBounds, computeFitScale } from '../../lib/aerolux/kinetic/mirrorLayout.js';
import { padPitch } from '../../lib/aerolux/vlpMetrics.js';
import VirtualLP from '../shared/VirtualLP.svelte';
import { t } from '../../stores/locale.svelte.js';

let {
    frames = new Map(),
    overlay = null,                 // snippet({ toScreen, pitch, snap })
    onCanvasClick = () => {},
    onCanvasDoubleClick = () => {},
} = $props();

const enabledDevices = $derived(kinetic.devices.filter(d => d.enabled));
const bounds = $derived(computeBounds(enabledDevices));

let canvasEl = $state(null);
let containerW = $state(0);
let containerH = $state(0);
const scale    = $derived(computeFitScale(containerW, containerH, bounds.width, bounds.height));
const tileSize = $derived(DEVICE_FOOTPRINT.width * scale);
const pitch    = $derived(padPitch(tileSize));   // px per canvas unit, inside every tile

// device centre in canvas units / in overlay px
const centreCanvas = d => ({ x: d.position.x + 4.5, y: d.position.y + 4.5 });
const centrePx = d => ({
    x: (d.position.x - bounds.minX) * scale + tileSize / 2,
    y: (d.position.y - bounds.minY) * scale + tileSize / 2,
});

function nearestBy(dist) {
    let best = null, bd = Infinity;
    for (const d of enabledDevices) { const v = dist(d); if (v < bd) { bd = v; best = d; } }
    return best;
}

/** canvas point -> overlay px, anchored on the nearest device's real pad layout */
function toScreen(pt) {
    const d = nearestBy(d => { const c = centreCanvas(d); return Math.hypot(pt.x - c.x, pt.y - c.y); });
    if (!d) return { x: 0, y: 0 };
    const c = centreCanvas(d), p = centrePx(d);
    return { x: p.x + (pt.x - c.x) * pitch, y: p.y + (pt.y - c.y) * pitch };
}

/** overlay px -> canvas point (inverse of toScreen) */
function toCanvas(px, py) {
    const d = nearestBy(d => { const p = centrePx(d); return Math.hypot(px - p.x, py - p.y); });
    if (!d) return { x: 0, y: 0 };
    const c = centreCanvas(d), p = centrePx(d);
    return { x: c.x + (px - p.x) / pitch, y: c.y + (py - p.y) / pitch };
}

function snap(pt) {
    const d = nearestBy(dv => { const c = centreCanvas(dv); return Math.hypot(pt.x - c.x, pt.y - c.y); });
    if (!d) return pt;
    const c = centreCanvas(d);
    const ox = pt.x - c.x, oy = pt.y - c.y; // canvas-space offset from device centre (== rx, ry in localToCanvas)

    // invert rotation exactly: continuous angle, rad = rotation*PI/180 like sampleDevice; Stage rotation is unbounded, so is this
    const rad = (Number(d.rotation) || 0) * Math.PI / 180;
    const cosR = Math.cos(rad), sinR = Math.sin(rad);
    const dx = ox * cosR + oy * sinR;   // rotation matrix inverse == transpose
    const dy = -ox * sinR + oy * cosR;

    const lx = Math.max(0, Math.min(9, Math.round(dx + 4.5)));
    const ly = Math.max(0, Math.min(9, Math.round(4.5 - dy))); // same convention localToCanvas uses: dy = LOCAL_CENTRE.y - local.y

    const sdx = lx - 4.5, sdy = 4.5 - ly;

    // re-apply rotation forward, identical to localToCanvas
    const rx = sdx * cosR - sdy * sinR;
    const ry = sdx * sinR + sdy * cosR;

    return { x: rx + c.x, y: ry + c.y };
}

function evtToCanvas(e) {
    const r = canvasEl.getBoundingClientRect();
    return toCanvas(e.clientX - r.left, e.clientY - r.top);
}
</script>

<div class="spm-wrap">
    <div class="spm-stage" bind:clientWidth={containerW} bind:clientHeight={containerH}>
        {#if !enabledDevices.length}
            <div class="spm-empty">
                <svg class="spm-empty-icon" viewBox="0 0 28 28" aria-hidden="true">
                    <rect x="1" y="1" width="7" height="7" rx="2" />
                    <rect x="10.5" y="1" width="7" height="7" rx="2" />
                    <rect x="20" y="1" width="7" height="7" rx="2" />
                    <rect x="1" y="10.5" width="7" height="7" rx="2" />
                    <rect class="spm-empty-accent" x="10.5" y="10.5" width="7" height="7" rx="2" />
                    <rect x="20" y="10.5" width="7" height="7" rx="2" />
                    <rect x="1" y="20" width="7" height="7" rx="2" />
                    <rect x="10.5" y="20" width="7" height="7" rx="2" />
                    <rect x="20" y="20" width="7" height="7" rx="2" />
                </svg>
                <p class="spm-empty-title">{t('studio.mirror.noDevicesTitle')}</p>
                <p class="spm-empty-copy">{t('studio.mirror.splineEmptyCopy')}</p>
            </div>
        {:else}
            <div class="spm-canvas" bind:this={canvasEl}
                 style="width:{bounds.width * scale}px; height:{bounds.height * scale}px"
                 onclick={e => onCanvasClick(evtToCanvas(e), e)}
                 ondblclick={e => onCanvasDoubleClick(evtToCanvas(e), e)}>
                {#each enabledDevices as device (device.id)}
                    <div class="spm-device"
                        style="left:{(device.position.x - bounds.minX) * scale}px; top:{(device.position.y - bounds.minY) * scale}px; width:{tileSize}px; height:{tileSize}px;">
                        <div class="spm-rotator" style="transform:rotate({device.rotation}deg)">
                            <VirtualLP sysexColors={frames.get(device.id) ?? new Map()} size={tileSize} interactive={false} progmenu={false} />
                        </div>
                        <div class="spm-label">
                            {device.instanceNo}
                            {#if device.isPrimary}<span class="spm-label-star" aria-label={t('studio.mirror.primary')}>★</span>{/if}
                        </div>
                    </div>
                {/each}
                {#if overlay}
                    <div class="spm-overlay">{@render overlay({ toScreen, pitch, snap })}</div>
                {/if}
            </div>
        {/if}
    </div>
</div>

<style>
.spm-wrap {
    display:    flex;
    flex:       1;
    min-height: 0;
    padding:    var(--space-3);
    box-sizing: border-box;
}

/* recessed pad stage */
.spm-stage {
    position:        relative;
    display:         flex;
    flex:            1;
    align-items:     center;
    justify-content: center;
    min-width:       0;
    min-height:      0;
    overflow:        hidden;
    border:          1px solid var(--color-border);
    border-radius:   var(--radius-lg);
    background:      var(--color-surface-0);
    box-shadow:      inset 0 1px 2px rgba(0, 0, 0, 0.12);
}
.spm-stage::before {
    content:          '';
    position:         absolute;
    inset:            0;
    background-image: radial-gradient(circle, var(--color-border-bright) 1px, transparent 1px);
    background-size:  20px 20px;
    opacity:          0.45;
    pointer-events:   none;
}

.spm-canvas { position: relative; z-index: 1; flex-shrink: 0; }
.spm-device { position: absolute; display: flex; align-items: center; justify-content: center; }
.spm-rotator { display: flex; transition: transform var(--duration-base, 200ms) var(--ease-smooth, ease); }

/* on-media badge: the tiles stay dark in both themes */
.spm-label {
    position:             absolute;
    left:                 4px;
    bottom:               4px;
    display:              inline-flex;
    align-items:          center;
    gap:                  3px;
    padding:              2px 5px;
    border:               1px solid rgba(255, 255, 255, 0.14);
    border-radius:        var(--radius-sm);
    background:           rgba(10, 13, 24, 0.68);
    color:                rgba(235, 231, 222, 0.88);
    font-size:            var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    line-height:          1.2;
    pointer-events:       none;
    backdrop-filter:      blur(8px);
    -webkit-backdrop-filter: blur(8px);
}
.spm-label-star { color: var(--color-accent); }

.spm-empty {
    position:        relative;
    z-index:         1;
    display:         flex;
    flex-direction:  column;
    align-items:     center;
    gap:             var(--space-2);
    padding:         var(--space-4);
    text-align:      center;
}
.spm-empty-icon { width: 28px; height: 28px; fill: var(--color-text-dim); }
.spm-empty-accent { fill: var(--color-accent); opacity: 0.9; }
.spm-empty-title { margin: 0; color: var(--color-text-secondary); font-size: var(--font-size-sm); font-weight: var(--font-weight-medium); }
.spm-empty-copy { max-width: 30ch; margin: 0; color: var(--color-text-secondary); font-size: var(--font-size-xs); line-height: var(--line-height-base); }

.spm-overlay { position: absolute; inset: 0; pointer-events: none; }
.spm-overlay :global(.spm-handle) { pointer-events: all; }
</style>