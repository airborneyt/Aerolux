<!-- src/components/shared/VirtualLP.svelte -->
<script>
import { onMount, onDestroy } from 'svelte';
import { scheduleVlpFrame, cancelVlpFrame, disposeVlpInstance } from '../../lib/aerolux/vlpScheduler.js';
import { getCachedGrid } from '../../lib/aerolux/midi-layout.js';
import { subscribeFrame } from '../../lib/aerolux/frameTicker.js';
import { GAP, FRAME_RATIO } from '../../lib/aerolux/vlpMetrics.js';
import { t, formatPercent } from '../../stores/locale.svelte.js';

let {
    sysexColors   = new Map(),  
    size          = 300,
    interactive   = true,
    progmenu      = true,
    pressedPads   = new Set(),
    onPadPress    = ( _sx) => {},
    onPadRelease  = ( _sx) => {},
    onPadCancel   = ( _sx) => {},
    rotation      = 0,          
    brightness    = 0.55,       
} = $props();

// Mirrors cellToPixel() in vlp_wgpu.rs; this copy drives hit-testing, so keep in sync.
function layoutMetrics(sz) {
    const frame = sz * FRAME_RATIO;
    const face = sz - frame * 2;
    const padH = (face - (11 * GAP)) / 10;
    const padW = (face - (11 * GAP)) / 10;
    const modeH = Math.max(3, sz * 0.035);
    const modeW = padW * 0.48;
    return { frame, face, padW, padH, modeH, modeW };
}

function cellToPixel(cell, sz) {
    const { frame, padW, padH, modeH, modeW } = layoutMetrics(sz);

    // y=-1 is only the MODE preview light now: the two Mk3 bottom rows are
    // merged into the one logical bottom row (y=0).
    if (cell.y === -1) {
        const px = (sz - modeW) / 2;
        const py = sz - modeH;
        return { px, py, pw: modeW, ph: modeH };
    }

    const dispRow = 9 - cell.y;
    const dispCol = cell.x;

    let pw = padW, ph = padH;
    if ([0, 9].includes(cell.x) && [0, 9].includes(cell.y)) {
        pw *= 0.68;
        ph *= 0.68;
    }
    const px = frame + GAP + dispCol * (padW + GAP) + (padW - pw) / 2;
    const py = frame + GAP + dispRow * (padH + GAP) + (padH - ph) / 2;
    return { px, py, pw, ph };
}

function centerBevelFor(cell) {
    if (cell.x === 5 && cell.y === 5) return 3;
    if (cell.x === 4 && cell.y === 5) return 4;
    if (cell.x === 5 && cell.y === 4) return 1;
    if (cell.x === 4 && cell.y === 4) return 2;
    return 0;
}

const instanceId = (() => {
    try {
        if (globalThis.crypto?.randomUUID) return `vlp-${globalThis.crypto.randomUUID()}`;
    } catch { }
    return `vlp-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
})();

let canvas  = $state(null);
let ctx2d   = null;
let dpr     = 1;
let dirty   = true;
let destroyed = false;
let unsubscribeFrame = null;
let fallback2d = false;
let padEntries = [];

function hasTauri() {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function ensureCtx2d() {
    if (!ctx2d && canvas) ctx2d = canvas.getContext('2d');
    return ctx2d;
}

let progMenuOpen  = $state(false);
let labelMode     = $state('none');  

function applyCanvasSize(sz) {
    const displayDpr = window.devicePixelRatio || 1;
    dpr = Math.min(displayDpr, sz < 120 ? 1 : sz < 240 ? 1.5 : 2);
    canvas.width  = sz * dpr;
    canvas.height = sz * dpr;
}

function buildPadEntries(sz) {
    padEntries = [];
    for (const cell of getCachedGrid()) {
        const { px, py, pw, ph } = cellToPixel(cell, sz);
        padEntries.push({ cell, px, py, pw, ph });
    }
    dirty = true;
}

const FADE_MS = 170;
let pressFade = new Map();     
let prevHeldKeySet = new Set();

function intensityFor(sx, now) {
    if (pressedPads.has(sx)) return 1;
    const releasedAt = pressFade.get(sx);
    if (releasedAt == null) return 0;
    const elapsed = now - releasedAt;
    if (elapsed >= FADE_MS) { pressFade.delete(sx); return 0; }
    return 1 - elapsed / FADE_MS;
}

/* Must run before intensities are sampled; ticker and collect() both call it. */
function updatePressFade(now = performance.now()) {
    for (const sx of prevHeldKeySet) {
        if (!pressedPads.has(sx) && !pressFade.has(sx)) pressFade.set(sx, now);
    }
    for (const sx of pressedPads) pressFade.delete(sx);
    prevHeldKeySet.clear();
    for (const sx of pressedPads) prevHeldKeySet.add(sx);
}

// Snapshots props at flush time (not schedule time), so coalesced requests render latest state.
const vlpEntry = {
    id: instanceId,
    collect: () => {
        if (destroyed) return null;
        if (!ensureCtx2d()) { fallback2d = true; draw2d(); return null; }

        // Flat [pad, r6, g6, b6]... Rust normalises /63 (as the old
        // texture upload did).
        const colors = [];
        const map = sysexColors instanceof Map ? sysexColors : new Map();
        for (const [pad, rgb] of map) {
            if (pad < 0 || pad > 127) continue;
            colors.push(pad, rgb[0] ?? 0, rgb[1] ?? 0, rgb[2] ?? 0);
        }

        const now = performance.now();
        updatePressFade(now);
        const pressed = [];
        for (const { cell } of padEntries) {
            if (cell.sysexPad == null) continue;
            const v = intensityFor(cell.sysexPad, now);
            if (v > 0) pressed.push(cell.sysexPad, v);
        }

        return {
            instanceId,
            size,
            width: canvas.width,
            height: canvas.height,
            brightness,
            colors,
            pressed,
        };
    },
    apply: ( bytes, W, H) => {
        if (destroyed) return;
        if (canvas.width !== W || canvas.height !== H) { dirty = true; return; }
        // Zero-copy view over the scheduler response buffer; putImageData still copies into the canvas.
        const view = new Uint8ClampedArray(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        ctx2d.putImageData(new ImageData(view, W, H), 0, 0);
        dirty = false;
    },
    fail: ( e) => {
        if (destroyed) return;
        console.warn('VirtualLP wgpu render failed, using 2d fallback:', e);
        fallback2d = true;
        draw2d();
    },
};

function draw() {
    if (destroyed) return;
    if (fallback2d) return draw2d();
    scheduleVlpFrame(vlpEntry);
}

function draw2d() {
    const ctx = ensureCtx2d();
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save(); ctx.scale(dpr, dpr);
    const map = sysexColors instanceof Map ? sysexColors : new Map();
    for (const { cell, px, py, pw, ph } of padEntries) {
        const rgb = cell.sysexPad == null ? null : map.get(cell.sysexPad);
        const pressed = cell.sysexPad != null && pressedPads.has(cell.sysexPad);
        ctx.fillStyle = pressed ? '#fff' : rgb && (rgb[0] || rgb[1] || rgb[2])
            ? `rgb(${Math.round(rgb[0] * 255 / 63)},${Math.round(rgb[1] * 255 / 63)},${Math.round(rgb[2] * 255 / 63)})`
            : `rgb(${Math.round(148 * brightness)},${Math.round(148 * brightness)},${Math.round(148 * brightness)})`;
        const bevel = centerBevelFor(cell);
        if (bevel) {
            const cut = pw * 0.19;
            ctx.beginPath();
            if (bevel === 1) { ctx.moveTo(px + cut, py); ctx.lineTo(px + pw, py); ctx.lineTo(px + pw, py + ph); ctx.lineTo(px, py + ph); ctx.lineTo(px, py + cut); }
            else if (bevel === 2) { ctx.moveTo(px, py); ctx.lineTo(px + pw - cut, py); ctx.lineTo(px + pw, py + cut); ctx.lineTo(px + pw, py + ph); ctx.lineTo(px, py + ph); }
            else if (bevel === 3) { ctx.moveTo(px, py); ctx.lineTo(px + pw, py); ctx.lineTo(px + pw, py + ph - cut); ctx.lineTo(px + pw - cut, py + ph); ctx.lineTo(px, py + ph); }
            else { ctx.moveTo(px, py); ctx.lineTo(px + pw, py); ctx.lineTo(px + pw, py + ph); ctx.lineTo(px + cut, py + ph); ctx.lineTo(px, py + ph - cut); }
            ctx.closePath(); ctx.fill();
        } else ctx.fillRect(px, py, pw, ph);
        ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = Math.max(0.5, pw * 0.035); ctx.strokeRect(px, py, pw, ph);
    }
    ctx.restore(); dirty = false;
}

function hitTest(cx, cy) {
    const rect = canvas.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const layoutSize = canvas.clientWidth || size;
    const scale = size / layoutSize;

    const relX = (cx - centerX) * scale;
    const relY = (cy - centerY) * scale;

    const rad = (Number(rotation) || 0) * Math.PI / 180;
    const cosR = Math.cos(rad), sinR = Math.sin(rad);
    const localX = relX * cosR + relY * sinR;  
    const localY = -relX * sinR + relY * cosR;

    const lx = localX + size / 2;
    const ly = localY + size / 2;

    for (const { cell, px, py, pw, ph } of padEntries) {
        if (lx >= px && lx <= px + pw && ly >= py && ly <= py + ph) {
            const bevel = centerBevelFor(cell);
            if (bevel) {
                let bx = (lx - px) / pw, by = (ly - py) / ph;
                if (bevel === 2) bx = 1 - bx;
                else if (bevel === 3) by = 1 - by;
                else if (bevel === 4) { bx = 1 - bx; by = 1 - by; }
                if (bx + by < 0.19) return null;
            }
            return cell.sysexPad;
        }
    }
    return null;
}

let _held = new Map();
const isHeld = sx => { for (const set of _held.values()) if (set.has(sx)) return true; return false; };

// shift-latch: shift+click toggles pads without releasing; letting go of shift releases them all
let _latched = new Set();

function releaseLatched() {
    for (const sx of _latched) onPadRelease(sx);
    _latched.clear();
}

function onPointerDown(e) {
    if (!interactive) return;
    if (e.shiftKey) {
        const sx = hitTest(e.clientX, e.clientY);
        if (sx === null) return;
        if (_latched.delete(sx)) onPadCancel(sx);
        else { _latched.add(sx); onPadPress(sx); }
        return;
    }
    canvas.setPointerCapture(e.pointerId);
    const sx = hitTest(e.clientX, e.clientY);
    if (sx === null || isHeld(sx)) return;
    if (!_held.has(e.pointerId)) _held.set(e.pointerId, new Set());
    _held.get(e.pointerId).add(sx);
    onPadPress(sx);
}

function onPointerMove(e) {
    const mine = _held.get(e.pointerId);
    if (!interactive || !mine) return;
    const sx = hitTest(e.clientX, e.clientY);
    if (sx !== null && !isHeld(sx)) { mine.add(sx); onPadPress(sx); }
}

function onPointerUp(e) {
    const mine = _held.get(e.pointerId);
    if (!mine) return;
    _held.delete(e.pointerId);
    for (const sx of mine) onPadRelease(sx);
}

function onKeyDown(e) {
    if (!progmenu) return;
    if (e.key === 'Alt') {
        e.preventDefault();
        progMenuOpen = !progMenuOpen;
    }
}
function onKeyUp(e)   { if (e.key === 'Shift') releaseLatched(); }

onMount(() => {
    applyCanvasSize(size);
    buildPadEntries(size);
    fallback2d = !hasTauri();
    dirty = true;
    unsubscribeFrame = subscribeFrame(now => {
        // Every frame: gating on pressFade.size would mean releases are never seen.
        updatePressFade(now);
        if (pressFade.size) dirty = true;
        if (dirty) draw();
    });
    if (fallback2d) draw2d();
    else draw();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup',   onKeyUp);
    window.addEventListener('blur',    releaseLatched);
});

onDestroy(() => {
    destroyed = true;
    unsubscribeFrame?.();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup',   onKeyUp);
    window.removeEventListener('blur',    releaseLatched);
    cancelVlpFrame(instanceId);
    if (hasTauri()) disposeVlpInstance(instanceId);
});


$effect(() => {
    void size;
    if (!canvas) return;
    applyCanvasSize(size);
    buildPadEntries(size);
    if (fallback2d) draw2d();
});

// Fingerprint covers membership AND values, so same-reference in-place mutations are caught.
function colorsFingerprint( map) {
    let h = map.size >>> 0;
    for (const [pad, rgb] of map) {
        h = (Math.imul(h, 31) + pad * 131 + (rgb?.[0] ?? 0) * 17 + (rgb?.[1] ?? 0) * 7 + (rgb?.[2] ?? 0)) >>> 0;
    }
    return h;
}
let _prevColSig = null;
$effect(() => {
    const ref = sysexColors instanceof Map ? sysexColors : null;
    const sig = ref ? colorsFingerprint(ref) : 0;
    if (sig !== _prevColSig) {
        _prevColSig = sig;
        dirty = true;
        if (fallback2d) draw2d();
    }
});

// Keyed on membership, not .size, so a same-size chord swap still re-triggers.
$effect(() => {
    const key = [...pressedPads].sort((a, b) => a - b).join(',');
    void key;
    dirty = true;
    if (fallback2d) draw2d();
});

$effect(() => {
    void brightness;
    dirty = true;
    if (fallback2d) draw2d();
});
</script>

<div class="vlp-shell" style="width:{size}px;height:{size}px;position:relative">
    <canvas
        bind:this={canvas}
        class="vlp-canvas"
        style="cursor:{interactive ? 'crosshair' : 'default'};display:block;width:{size}px;height:{size}px"
        onpointerdown={onPointerDown}
        onpointermove={onPointerMove}
        onpointerup={onPointerUp}
        onpointercancel={onPointerUp}
    ></canvas>

    <svg class="vlp-hardware-edge" width={size} height={size} aria-hidden="true">
        <path
            d="M 1.5 1.5 H {size - 1.5} V {size - 1.5} H {size / 2 + size * 0.024} V {size - size * 0.037} H {size / 2 - size * 0.024} V {size - 1.5} H 1.5 Z"
            fill="none" stroke="rgba(190,198,208,0.24)" stroke-width="1.5" />
        <rect x="5" y="5" width={size - 10} height={size - 10} rx="2"
            fill="none" stroke="rgba(0,0,0,0.24)" stroke-width="1" />
    </svg>

    {#if progMenuOpen}
        <div class="vlp-prog-menu" onclick={e => e.stopPropagation()}>
            <p class="vlp-prog-title">{t('shared.virtualLp.programmer')}</p>

            <label class="vlp-prog-row">
                <span>{t('shared.virtualLp.labels')}</span>
                <select bind:value={labelMode} class="vlp-prog-select">
                    <option value="none">{t('shared.none')}</option>
                    <option value="sysex">{t('shared.virtualLp.sysexPadOption')}</option>
                    <option value="note">{t('shared.virtualLp.exportNoteOption')}</option>
                    <option value="xy">x,y</option>
                </select>
            </label>

            <label class="vlp-prog-row">
                <span>{t('shared.virtualLp.offBrightness')}</span>
                <input
                    type="range" min="0" max="1" step="0.01"
                    value={brightness}
                    oninput={e => brightness = parseFloat(e.target.value)}
                    class="vlp-prog-slider"
                />
                <span class="vlp-prog-val">{formatPercent(brightness)}</span>
            </label>

            <p class="vlp-prog-hint">{t('shared.virtualLp.pressAltToToggle')}</p>
        </div>
    {/if}

    {#if labelMode !== 'none'}
        <svg class="vlp-labels"
             width={size} height={size}
             style="position:absolute;top:0;left:0;pointer-events:none">
            {#each padEntries as { cell, px, py, pw, ph }}
                {@const label = labelMode === 'sysex'  ? (cell.sysexPad ?? '—')
                               : labelMode === 'note'   ? (cell.exportNote ?? '—')
                               : `${cell.x},${cell.y}`}
                <text
                    x={px + pw / 2}
                    y={py + ph / 2}
                    text-anchor="middle"
                    dominant-baseline="middle"
                    font-size={Math.max(5, pw * 0.27)}
                    font-family="monospace"
                    fill="rgba(255,255,255,0.35)"
                >{label}</text>
            {/each}
        </svg>
    {/if}
</div>

<style>
.vlp-shell {
    overflow:      hidden;
    background:    rgb(7, 7, 8);
    border:        1px solid var(--color-border, rgba(255,255,255,0.08));
    border-radius: var(--radius-md, 9px);
    box-shadow:    var(--shadow-card, 0 1px 3px rgba(0,0,0,0.40), 0 4px 16px rgba(0,0,0,0.28));
    transition:    border-color var(--duration-fast, 120ms) var(--ease-smooth, ease),
                   box-shadow   var(--duration-fast, 120ms) var(--ease-smooth, ease);
}
.vlp-shell:has(.vlp-canvas:hover) {
    border-color: var(--color-border-bright, rgba(255,255,255,0.16));
}

.vlp-canvas {
    image-rendering: pixelated;
    /* Renderer can't clip to a radius; shell border-radius + overflow:hidden crops it. */
}

.vlp-hardware-edge {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: visible;
}

.vlp-prog-menu {
    position:        absolute;
    top:             8px;
    left:            8px;
    width:           90%;
    background:      var(--color-glass-modal, rgba(10,10,18,0.92));
    border:          1px solid var(--color-border-bright, rgba(255,255,255,0.12));
    border-radius:   var(--radius-lg, 13px);
    padding:         10px 12px;
    backdrop-filter:         blur(16px) saturate(1.4);
    -webkit-backdrop-filter: blur(16px) saturate(1.4);
    box-shadow:      var(--shadow-modal, 0 24px 80px rgba(0,0,0,0.65), 0 4px 20px rgba(0,0,0,0.40));
    display:         flex;
    flex-direction:  column;
    gap:             7px;
    z-index:         10;
    min-width:       200px;
    font-size:       11px;
    color:           var(--color-text-secondary, rgba(255,255,255,0.7));
    font-family:     inherit;
    animation:       vlp-menu-in 140ms var(--ease-out, ease-out) both;
}

@keyframes vlp-menu-in {
    from { opacity: 0; transform: translateY(-4px) scale(0.97); }
    to   { opacity: 1; transform: translateY(0)    scale(1);    }
}

.vlp-prog-title {
    font-size:      10px;
    font-weight:    700;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color:          var(--color-text-dim, rgba(255,255,255,0.3));
    margin-bottom:  2px;
}

.vlp-prog-row {
    display:     flex;
    align-items: center;
    gap:         8px;
    cursor:      default;
}

.vlp-prog-row span:first-child {
    min-width:   60px;
    opacity:   0.6;
}

.vlp-prog-select {
    background:    var(--color-surface-2, rgba(255,255,255,0.07));
    border:        1px solid var(--color-border-input, rgba(255,255,255,0.1));
    border-radius: var(--radius-sm, 6px);
    color:         inherit;
    font-size:     11px;
    padding:       3px 5px;
    font-family:   inherit;
    flex:          1;
    cursor:        pointer;
    transition:    border-color var(--duration-fast, 120ms) var(--ease-smooth, ease);
}
.vlp-prog-select:hover  { border-color: var(--color-border-bright, rgba(255,255,255,0.2)); }
.vlp-prog-select:focus  { outline: none; border-color: var(--color-accent, #f5a623); }

.vlp-prog-slider {
    flex:   1;
    height: 3px;
}

.vlp-prog-val {
    min-width:   28px;
    text-align:  right;
    color:       var(--color-text-dim, rgba(255,255,255,0.5));
    font-family: 'Syne', monospace;
}

.vlp-prog-hint {
    font-size:  9px;
    color:      var(--color-text-dim, rgba(255,255,255,0.3));
    margin-top: 2px;
}

.vlp-labels { overflow: visible; }
</style>
