<script>
import { kinetic } from '../../stores/kinetic.svelte.js';
import { DEVICE_FOOTPRINT } from '../../lib/aerolux/kinetic/devicePlacement.js';
import { computeBounds, computeFitScale } from '../../lib/aerolux/kinetic/mirrorLayout.js';
import { padPitch } from '../../lib/aerolux/vlpMetrics.js';
import VirtualLP from '../shared/VirtualLP.svelte';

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

/**
    snaps a canvas point to the nearest real pad centre of the nearest
    device. done in the device's LOCAL grid (inverse of localToCanvas), so
    it stays correct for rotated devices and non-integer device positions.
    local x/y are clamped to 0..9 (the addressable grid, incl. edge buttons).
*/
function snap(pt) {
    const d = nearestBy(dv => { const c = centreCanvas(dv); return Math.hypot(pt.x - c.x, pt.y - c.y); });
    if (!d) return pt;
    const c = centreCanvas(d);
    const ox = pt.x - c.x, oy = pt.y - c.y; // canvas-space offset from device centre (== rx, ry in localToCanvas)

    // invert localToCanvas's rotation exactly (continuous angle, matches
    // sampleDevice.js's rad = rotation * PI/180, not a 90°-step switch --
    // Stage now allows unbounded rotation, so this must too).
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

<div class="spm-wrap" bind:clientWidth={containerW} bind:clientHeight={containerH}>
    {#if !enabledDevices.length}
        <p class="al-hint-text">No enabled devices. Add one from the Stage.</p>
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
                    <div class="spm-label">{device.instanceNo}{#if device.isPrimary} ★{/if}</div>
                </div>
            {/each}
            {#if overlay}
                <div class="spm-overlay">{@render overlay({ toScreen, pitch, snap })}</div>
            {/if}
        </div>
    {/if}
</div>

<style>
.spm-wrap { display: flex; align-items: center; justify-content: center; width: 100%; flex: 1; min-height: 0; overflow: hidden; padding: 16px; box-sizing: border-box; }
.spm-canvas { position: relative; flex-shrink: 0; }
.spm-device { position: absolute; display: flex; align-items: center; justify-content: center; }
.spm-rotator { display: flex; transition: transform var(--duration-base, 200ms) var(--ease-smooth, ease); }
.spm-label { position: absolute; left: 0; bottom: 0; padding: 2px 4px; background: rgba(0,0,0,0.2); font: 8px 'Geist Mono', monospace; color: rgba(255,255,255,0.75); pointer-events: none; }
.spm-overlay { position: absolute; inset: 0; pointer-events: none; }
.spm-overlay :global(.spm-handle) { pointer-events: all; }
</style>