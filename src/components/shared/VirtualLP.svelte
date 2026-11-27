<script>
// ════════════════════════════════════════════════════════════════════
// VirtualLP.svelte — WebGL2 Launchpad preview
// Colour pipeline: sRGB 6-bit palette → linear light → P3 (if avail)
// Instanced rendering: one draw call for all pads per frame.
// ════════════════════════════════════════════════════════════════════
import { onMount, onDestroy } from 'svelte';
import { getCachedGrid } from '../../lib/aerolux/midi-layout.js';
import { subscribeFrame } from '../../lib/aerolux/frameTicker.js';
import { unrotatePoint } from '../../lib/aerolux/kinetic/mirrorLayout.js';
import { GAP, FRAME_RATIO } from '../../lib/aerolux/vlpMetrics.js';

// ── Props ─────────────────────────────────────────────────────────
let {
    sysexColors   = new Map(),   // Map<sysexPad, [r6,g6,b6]>
    size          = 300,
    interactive   = true,
    progmenu      = true,
    pressedPads   = new Set(),
    onPadPress    = (/** @type {number} */ _sx) => {},
    onPadRelease  = (/** @type {number} */ _sx) => {},
    onPadCancel   = (/** @type {number} */ _sx) => {},
    rotation      = 0,           // CSS rotation applied by the parent, for hit-testing
    brightness    = 0.55,        // 0.0–1.0 off-pad level; active LED colours stay unchanged
} = $props();

// ── Layout math ───────────────────────────────────────────────────
// The display grid is 10 columns × 10 rows (x=0..9, y=0..9, top-left origin
// in display space), plus a short mode-light row below.
// y=9 in coord space → display row 0 (top); y=0 → display row 9 (bottom).
// x=0..9 in coord space → display col 0..9.
//
function layoutMetrics(sz) {
    const frame = sz * FRAME_RATIO;
    const face = sz - frame * 2;
    const padH = (face - (11 * GAP)) / 10;
    const padW = (face - (11 * GAP)) / 10;
    const modeH = Math.max(3, sz * 0.035);
    const modeW = padW * 0.48;
    return { frame, face, padW, padH, modeH, modeW };
}

// Convert a cell's (x,y) coord to canvas pixel (top-left of the pad).
// x,y in Launchpad coord space (x=0..9, y=-1..9; y=9=top; y=-1=mode row).
function cellToPixel(cell, sz) {
    const { frame, face, padW, padH, modeH, modeW } = layoutMetrics(sz);

    if (cell.y === -1) {
        // Launchpad Pro MK2 mode indicator, set into the bottom-edge notch.
        const px = (sz - modeW) / 2;
        const py = sz - modeH;
        return { px, py, pw: modeW, ph: modeH };
    }

    // Normal grid rows: y=9 → dispRow=0 (top), y=0 → dispRow=9 (bottom)
    const dispRow = 9 - cell.y;
    const dispCol = cell.x;

    // Fractional x (e.g. logo at x=4.5) — centre the pad
    let pw = padW, ph = padH;
    // Four corner controls use the same outlined style, at a smaller scale.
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

// ── WebGL state ───────────────────────────────────────────────────
let canvas  = $state(null);
let gl      = null;
let prog    = null;
let vao     = null;
let colTex  = null;      // 128×1 RGBA texture, one texel per SysEx pad
let colData = null;      // Float32Array (128*4)
let dpr     = 1;
let dirty   = true;
let unsubscribeFrame = null;
let pressedData = new Float32Array(0);
let fallback2d = false;
let ctx2d = null;
let hasGLContext = false;

// Uniform locations
let uRes, uOffBrightness, uColTex;
// Attribute locations (per-instance)
let aRect, aColIdx, aPressed, aCenterBevel;

// ── Programmer menu state ─────────────────────────────────────────
let progMenuOpen  = $state(false);
let labelMode     = $state('none');   // 'none'|'sysex'|'note'|'xy'

// ── GLSL shaders ─────────────────────────────────────────────────
// Vertex: receives per-instance rect (x,y,w,h in CSS px), colour-texture
//         index, and pressed flag. Outputs UV for colour lookup.

const VS = `#version 300 es
precision highp float;

// Per-instance attributes
in vec4  aRect;     // x, y, w, h  (CSS pixels, top-left origin)
in float aColIdx;   // SysEx pad index 0-127; -1 = unlit/virtual
in float aPressed;  // 0 or 1
in float aCenterBevel; // inward-facing central corner: 1 TL, 2 TR, 3 BL, 4 BR

uniform vec2 uRes;  // canvas CSS size in px

out vec2  vUV;      // 0..1 within the pad
flat out float vColIdx;
flat out float vPressed;
flat out float vCenterBevel;

void main() {
    // Expand unit quad [-0.5..0.5] to pad rect
    vec2 quad[4];
    quad[0] = vec2(0.0, 0.0);
    quad[1] = vec2(1.0, 0.0);
    quad[2] = vec2(0.0, 1.0);
    quad[3] = vec2(1.0, 1.0);

    vec2 q = quad[gl_VertexID];
    vec2 pos = vec2(aRect.x, aRect.y) + q * vec2(aRect.z, aRect.w);

    // Convert to clip space (y-flip: CSS y=0 is top, GL y=0 is bottom)
    vec2 clip = (pos / uRes) * 2.0 - 1.0;
    clip.y = -clip.y;

    gl_Position = vec4(clip, 0.0, 1.0);
    vUV         = q;
    vColIdx     = aColIdx;
    vPressed    = aPressed;
    vCenterBevel = aCenterBevel;
}
`;

// Fragment: samples colour texture.
// brightness, and pressed highlight.
const FS = `#version 300 es
precision highp float;

uniform sampler2D uColTex;
uniform float     uOffBrightness;

in vec2  vUV;
flat in float vColIdx;
flat in float vPressed;
flat in float vCenterBevel;

out vec4 fragColor;

void main() {
    vec3 bg  = vec3(0.58 * uOffBrightness);
    vec3 col = bg;
    bool lit = false;

    if (vColIdx >= 0.0) {
        float u   = (vColIdx + 0.5) / 128.0;
        vec4  tex = texture(uColTex, vec2(u, 0.5));
        vec3 raw = tex.rgb;
        lit = dot(raw, vec3(1.0)) > 0.001;
        col = lit ? raw : bg;
    }

    // Fine bevel line gives the unlit pads the engraved outline of hardware keys.
    float edge = min(min(vUV.x, 1.0 - vUV.x), min(vUV.y, 1.0 - vUV.y));
    if (edge < 0.035) col = mix(col, lit ? vec3(0.075) : bg * 0.72, 0.72);

    // Chamfer the inward-facing corner of each of the four central pads.
    float alpha = 1.0;
    if (vCenterBevel > 0.5) {
        vec2 corner = vUV;
        if (vCenterBevel > 1.5 && vCenterBevel < 2.5) corner = vec2(1.0 - vUV.x, vUV.y);
        else if (vCenterBevel > 2.5 && vCenterBevel < 3.5) corner = vec2(vUV.x, 1.0 - vUV.y);
        else if (vCenterBevel > 3.5) corner = vec2(1.0 - vUV.x, 1.0 - vUV.y);

        float diagonal = corner.x + corner.y;
        if (diagonal < 0.19) {
            alpha = 0.0;
        } else {
            float bevelRidge = 1.0 - smoothstep(0.012, 0.032, abs(diagonal - 0.19));
            vec3 bevelLight = lit ? vec3(0.30) : min(bg + vec3(0.12), vec3(0.85));
            col = mix(col, bevelLight, bevelRidge * 0.6);
        }
    }

    // pointerdown reads as an immediate, unmistakable white flash regardless
    // of the pad's own colour (or lack of one); vPressed decays from 1 -> 0
    // after release (computed per-frame in JS, see uploadPressed/FADE_MS),
    // so letting go reads as a soft glow fading out rather than a hard cut.
    col = mix(col, vec3(1.0), vPressed * 0.94);

    fragColor = vec4(col, alpha);
}`;

// ── Canvas sizing ─────────────────────────────────────────────────
function applyCanvasSize(sz) {
    const displayDpr = window.devicePixelRatio || 1;
    dpr = Math.min(displayDpr, sz < 120 ? 1 : sz < 240 ? 1.5 : 2);
    canvas.width  = sz * dpr;
    canvas.height = sz * dpr;
}

// ── WebGL init ────────────────────────────────────────────────────
function initGL() {
    applyCanvasSize(size);
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: true, depth: false, stencil: false });
    if (!gl) {
        // Browsers cap the number of WebGL contexts. Later previews retain
        // the same colour and pad layout through Canvas 2D instead.
        fallback2d = true;
        ctx2d = canvas.getContext('2d');
        if (!ctx2d) return false;
        buildInstanceBuffers(size);
        return true;
    }
    hasGLContext = true;
    function compile(type, src) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error('VirtualLP shader error:', gl.getShaderInfoLog(shader));
        return shader;
    }
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error('VirtualLP link error:', gl.getProgramInfoLog(prog));

    // Uniform locations
    uRes        = gl.getUniformLocation(prog, 'uRes');
    uOffBrightness = gl.getUniformLocation(prog, 'uOffBrightness');
    uColTex     = gl.getUniformLocation(prog, 'uColTex');

    // Attribute locations
    aRect    = gl.getAttribLocation(prog, 'aRect');
    aColIdx  = gl.getAttribLocation(prog, 'aColIdx');
    aPressed = gl.getAttribLocation(prog, 'aPressed');
    aCenterBevel = gl.getAttribLocation(prog, 'aCenterBevel');

    // VAO + instance buffers — populated in buildInstanceBuffers()
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    // Colour texture — 128×1 RGBA32F (linear light)
    colTex  = gl.createTexture();
    colData = new Float32Array(128 * 4); // rgba per pad
    gl.bindTexture(gl.TEXTURE_2D, colTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 128, 1, 0,
                  gl.RGBA, gl.FLOAT, colData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindVertexArray(null);

    buildInstanceBuffers(size);
    return true;
}

// ── Instance buffers ──────────────────────────────────────────────
// Each pad = one instance. Instance data: rect(4f) + colIdx(1f) + pressed(1f)
// Rebuilt only when `size` changes now.

let instanceCount  = 0;
let rectBuf        = null;
let colIdxBuf      = null;
let pressedBuf     = null;
let centerBevelBuf = null;
let padEntries     = []; // { cell, px, py, pw, ph } — for hit testing

function buildInstanceBuffers(sz) {
    if (!gl && !fallback2d) return;

    const cells = getCachedGrid();
    padEntries  = [];

    const rects    = [];
    const colIdxs  = [];
    const presseds = [];
    const centerBevels = [];

    for (const cell of cells) {
        const pix = cellToPixel(cell, sz);
        if (!pix) continue;

        const { px, py, pw, ph } = pix;
        padEntries.push({ cell, px, py, pw, ph });

        rects.push(px, py, pw, ph);
        colIdxs.push(cell.sysexPad !== null ? cell.sysexPad : -1);
        presseds.push(0);
        centerBevels.push(centerBevelFor(cell));
    }

    instanceCount = padEntries.length;
    pressedData = new Float32Array(instanceCount);

    if (fallback2d) { dirty = true; draw2d(); return; }
    gl.bindVertexArray(vao);

    // Rect buffer — vec4, per instance
    if (!rectBuf) rectBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, rectBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rects), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aRect);
    gl.vertexAttribPointer(aRect, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(aRect, 1);

    // ColIdx buffer — float, per instance
    if (!colIdxBuf) colIdxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, colIdxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colIdxs), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aColIdx);
    gl.vertexAttribPointer(aColIdx, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(aColIdx, 1);

    // Pressed buffer — float, per instance, updated each frame
    if (!pressedBuf) pressedBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pressedBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(presseds), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aPressed);
    gl.vertexAttribPointer(aPressed, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(aPressed, 1);

    if (!centerBevelBuf) centerBevelBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, centerBevelBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(centerBevels), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aCenterBevel);
    gl.vertexAttribPointer(aCenterBevel, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(aCenterBevel, 1);

    gl.bindVertexArray(null);
    dirty = true;
}

// ── Colour texture upload ─────────────────────────────────────────
function uploadColours() {
    if (!gl || !colTex) return;

    colData.fill(0);

    const map = sysexColors instanceof Map ? sysexColors : new Map();

    for (const [pad, rgb] of map) {
        if (pad < 0 || pad > 127) continue;
        const r6 = rgb[0] ?? 0;
        const g6 = rgb[1] ?? 0;
        const b6 = rgb[2] ?? 0;
        // RGB63 values are already the device/display channel values used by
        // the rest of the app. Keep them encoded directly so the preview
        // matches the palette and physical Launchpad output.
        const i = pad * 4;
        colData[i + 0] = r6 / 63;
        colData[i + 1] = g6 / 63;
        colData[i + 2] = b6 / 63;
        colData[i + 3] = 1.0;
    }

    gl.bindTexture(gl.TEXTURE_2D, colTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 1,
                     gl.RGBA, gl.FLOAT, colData);
    dirty = true;
}

// ── Pressed buffer update ───────────────────────────────────────────
// A pad's press intensity is 1 while actually held (instant, no attack —
// a button press should read as immediate, not eased in), then decays
// linearly to 0 over FADE_MS once released, so letting go still feels like
// a deliberate, visible action rather than the light just vanishing.
const FADE_MS = 170;
let pressFade = new Map();      // sysexPad -> release timestamp (performance.now())
let prevHeldKeySet = new Set(); // held set as of the last uploadPressed() call

function intensityFor(sx, now) {
    if (pressedPads.has(sx)) return 1;
    const releasedAt = pressFade.get(sx);
    if (releasedAt == null) return 0;
    const elapsed = now - releasedAt;
    if (elapsed >= FADE_MS) { pressFade.delete(sx); return 0; }
    return 1 - elapsed / FADE_MS;
}

/** diffs the held set against last time so a released pad starts fading
    from full intensity, then (re)uploads every pad's current intensity. */
function uploadPressed(now = performance.now()) {
    if (!gl || !pressedBuf || !padEntries.length) return;

    // Reuse the prior held set to detect releases without allocating per frame.
    for (const sx of prevHeldKeySet) {
        if (!pressedPads.has(sx) && !pressFade.has(sx)) pressFade.set(sx, now);
    }
    for (const sx of pressedPads) pressFade.delete(sx);
    prevHeldKeySet.clear();
    for (const sx of pressedPads) prevHeldKeySet.add(sx);

    for (let i = 0; i < padEntries.length; i++) {
        const sx = padEntries[i].cell.sysexPad;
        pressedData[i] = sx !== null ? intensityFor(sx, now) : 0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, pressedBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pressedData);
    dirty = true;
}

// ── Draw ──────────────────────────────────────────────────────────
function draw() {
    if (fallback2d) return draw2d();
    if (!gl || !prog || !vao) return;

    const W = canvas.width;
    const H = canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(prog);
    gl.uniform2f(uRes, size, size);  // CSS px
    gl.uniform1f(uOffBrightness, brightness);
    gl.uniform1i(uColTex, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, colTex);

    gl.bindVertexArray(vao);
    // 4 vertices per quad (triangle strip), instanceCount instances
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instanceCount);
    gl.bindVertexArray(null);

    dirty = false;
}

function draw2d() {
    if (!ctx2d) return;
    const ctx = ctx2d;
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

// ── Hit testing ───────────────────────────────────────────────────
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
    const localX = relX * cosR + relY * sinR;   // R(rad)^T == R(-rad) for a rotation matrix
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

// held pads are tracked per pointer, so each finger/pointer releases only its own pads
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

// ── Programmer menu (Alt key) ─────────────────────────────────────
function onKeyDown(e) { 
    if (!progmenu) return;
    if (e.key === 'Alt') { 
        e.preventDefault(); 
        progMenuOpen = !progMenuOpen;  
    } 
}
function onKeyUp(e)   { if (e.key === 'Shift') releaseLatched(); }

// ── Lifecycle ─────────────────────────────────────────────────────
onMount(() => {
    if (initGL()) {
        if (!fallback2d) uploadColours();
        else draw2d();
        unsubscribeFrame = subscribeFrame(now => {
            if (pressFade.size && !fallback2d) uploadPressed(now);
            if (dirty) draw();
        });
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup',   onKeyUp);
    window.addEventListener('blur',    releaseLatched);
});

onDestroy(() => {
    unsubscribeFrame?.();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup',   onKeyUp);
    window.removeEventListener('blur',    releaseLatched);
    if (gl && hasGLContext) {
        gl.deleteProgram(prog);
        gl.deleteTexture(colTex);
        gl.deleteBuffer(rectBuf);
        gl.deleteBuffer(colIdxBuf);
        gl.deleteBuffer(pressedBuf);
        gl.deleteBuffer(centerBevelBuf);
        gl.deleteVertexArray(vao);
    }
});

// ── Reactive effects ──────────────────────────────────────────────

// Size change → full rebuild.
$effect(() => {
    void size;
    if (gl || fallback2d) {
        applyCanvasSize(size);
        buildInstanceBuffers(size);
        if (!fallback2d) uploadColours();
        else draw2d();
    }
});

// Colour map change → texture upload only (dirty flag set inside)
let _prevColRef = null;
$effect(() => {
    const ref = sysexColors instanceof Map ? sysexColors : null;
    // Track both reference change and Map size change
    const sig = ref ? ref.size : 0;
    void sig;
    if (fallback2d) { draw2d(); }
    else if (gl && (ref !== _prevColRef || sig !== _prevColRef?.size)) {
        _prevColRef = ref;
        uploadColours();
    }
});

// Pressed pads change → pressed buffer only. Keyed on actual membership
// (sorted + joined) rather than .size, so e.g. a chord swap that adds one
// pad and drops another in the same tick (same size) still re-triggers.
$effect(() => {
    const key = [...pressedPads].sort((a, b) => a - b).join(',');
    void key;
    if (fallback2d) draw2d();
    else if (gl) uploadPressed();
});

// Brightness change → just mark dirty, uniform is set each draw
$effect(() => {
    void brightness;
    dirty = true;
    if (fallback2d) draw2d();
});
</script>

<!-- ── Canvas shell ──────────────────────────────────────────────── -->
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

    <!-- Programmer menu overlay (Alt held) -->
    {#if progMenuOpen}
        <div class="vlp-prog-menu" onclick={e => e.stopPropagation()}>
            <p class="vlp-prog-title">Programmer</p>

            <label class="vlp-prog-row">
                <span>Labels</span>
                <select bind:value={labelMode} class="vlp-prog-select">
                    <option value="none">None</option>
                    <option value="sysex">SysEx pad</option>
                    <option value="note">Export note</option>
                    <option value="xy">x,y</option>
                </select>
            </label>

            <label class="vlp-prog-row">
                <span>Off brightness</span>
                <input
                    type="range" min="0" max="1" step="0.01"
                    value={brightness}
                    oninput={e => brightness = parseFloat(e.target.value)}
                    class="vlp-prog-slider"
                />
                <span class="vlp-prog-val">{Math.round(brightness * 100)}%</span>
            </label>

            <p class="vlp-prog-hint">Press Alt to toggle</p>
        </div>
    {/if}

    <!-- Canvas label overlay (SVG, zero-cost when labelMode=none) -->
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
    /* the canvas itself stays square-cornered (WebGL can't clip to a
       radius); the shell's own border-radius + overflow:hidden crops it,
       so the rounding still reads correctly from the outside. */
}

.vlp-hardware-edge {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: visible;
}

/* ── Programmer menu ─────────────────────────────────────────── */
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
    min-width: 60px;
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

/* ── SVG label overlay ────────────────────────────────────────── */
.vlp-labels { overflow: visible; }
</style>
