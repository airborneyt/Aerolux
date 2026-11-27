<script module>
const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime, uEnergy, uMix, uDesat, uWarn, uDanger, uBloom, uPulse, uDeep, uShadow;
uniform float uFill, uOrb, uGlow, uSX, uSY;
uniform vec2 uBodyOff;
uniform vec2 uCL, uCR, uRL, uRR;
uniform float uRotL, uRotR, uBL, uBR;
uniform vec4 uWL, uWR;
uniform vec2 uAL, uAR;
uniform vec2 uDotC;
uniform float uDotR, uDotW;
uniform float uMergeK, uEffect, uEffectAmt, uEffectT, uEffectW;
uniform vec2 uEffectDir;
uniform vec3 uEffectP;
uniform sampler2D uStar;
uniform sampler2D uChev;
const float SHAPE_RANGE = 0.2;   // matches airbotOrbShapeTex.js
out vec4 o;

float layer(vec2 q, float t, float f, float ph, float warp) {
    return 0.5 + 0.5 * sin(q.x * f + t + sin(q.y * f * 0.8 - t * 0.6 + ph) * 1.4 * warp);
}

// Colour ramp for the working gradient: blue, violet, orange, yellow. Each stop is joined
// with a quintic curve, so the colour changes continuously with no visible seam.
vec3 ramp(float t) {
    vec3 C0 = vec3(0.227, 0.522, 1.0), C1 = vec3(0.557, 0.420, 1.0);
    vec3 C2 = vec3(1.0, 0.549, 0.259), C3 = vec3(1.0, 0.820, 0.400);
    float s = clamp(t, 0.0, 1.0) * 3.0;
    float i = floor(min(s, 2.999));
    float f = s - i;
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec3 a = i < 0.5 ? C0 : (i < 1.5 ? C1 : C2);
    vec3 b = i < 0.5 ? C1 : (i < 1.5 ? C2 : C3);
    return mix(a, b, f);
}

// One smooth scalar field from three slow layers, mapped through the ramp. There are no
// hard thresholds, so the colours blend into one another.
vec3 composite(vec2 q, float y, float warp) {
    float t = uTime;
    float a = layer(q, t * 0.9, 2.2, 0.0, warp);
    float b = layer(q, t * 0.55, 1.7, 1.3, warp);
    float c = layer(q, t * 1.6, 2.9, 2.6, warp);
    float f = a * 0.5 + b * 0.3 + c * 0.2 - y * 0.25;
    return ramp(smoothstep(0.1, 0.9, f));
}

// Ellipse distance (approximate SDF). It is smooth in the radii, so blinks and drop
// stretch never switch which axis is the short one, and the edge never kinks.
float ellipseD(vec2 v, vec2 rad, float ang) {
    float c = cos(ang), s = sin(ang);
    vec2 l = vec2(c * v.x + s * v.y, -s * v.x + c * v.y);
    vec2 r = max(rad, vec2(1e-4));
    float k0 = length(l / r);
    float k1 = length(l / (r * r));
    return k0 * (k0 - 1.0) / max(k1, 1e-5);
}

float capsuleD(vec2 v, vec2 half_, float r) {
    vec2 d = abs(v) - (half_ - vec2(r));
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}

float sdHeart(vec2 p) {
    p.x = abs(p.x);
    if (p.y + p.x > 1.0) return sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
    return sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)),
                    dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0))))
           * sign(p.x - p.y);
}

// Distance to a curve of radius R: an upward arc (sgn 1) or a downward arc (sgn -1).
float arcD(vec2 v, float R, float sgn) {
    vec2 w = vec2(v.x, sgn * v.y);
    vec2 c0 = vec2(0.0, -0.35 * R);
    vec2 q = w - c0;
    float len = length(q);
    vec2 proj = c0 + q / max(len, 1e-4) * R;
    float ex = 0.94 * R;
    float ring = abs(len - R);
    float e = min(length(w - vec2(ex, 0.0)), length(w - vec2(-ex, 0.0)));
    return mix(e, ring, step(0.0, proj.y));
}

// Fill distance: dot, capsule and heart blended by their weights.
float fillD(vec2 v, vec2 rad, float rot, vec4 w) {
    float fw = w.x + w.y + w.z;
    if (fw <= 1e-4) return 1.0;
    float m = sqrt(rad.x * rad.y);
    float dDot = ellipseD(v, rad, rot);
    float dCap = capsuleD(v, rad, min(rad.x, rad.y));
    float dHeart = sdHeart(v / (m * 2.2)) * m * 2.2;
    return (w.x * dDot + w.y * dCap + w.z * dHeart) / fw;
}

// Stroke distance: a ring, or a happy (up) or sad (down) curve. Zero on the line itself.
float strokeD(vec2 v, vec2 rad, vec2 arcS) {
    float m = sqrt(rad.x * rad.y);
    float dRing = abs(length(v) - m * 0.9);
    float dH = arcD(v, m * 1.1, 1.0);
    float dS = arcD(v, m * 1.1, -1.0);
    return dRing * (1.0 - arcS.x - arcS.y) + dH * arcS.x + dS * arcS.y;
}

float smin(float a, float b, float k) {
    if (k <= 1e-6) return min(a, b);
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}

// A soft luminous body: resting dots and merged blobs. The glow falls off around it.
void addFill(float d, float b, vec3 gradHere, inout vec3 inner) {
    if (b <= 0.0) return;
    float soft = 0.085 + 0.10 * uOrb;
    float inside = clamp(-d * 6.0, 0.0, 1.0);
    float body = (1.0 - smoothstep(-soft, soft, d)) * (0.45 + 0.55 * inside) * b;
    vec3 eyeBlue = mix(vec3(0.26, 0.56, 0.98), vec3(0.70, 0.91, 1.0), smoothstep(0.0, 1.0, inside));
    vec3 eyeCol = mix(eyeBlue, gradHere, uFill);
    vec3 glowCol = mix(vec3(0.40, 0.72, 1.0), gradHere, uFill);
    float dd = max(d, 0.0);
    inner += glowCol * (exp(-dd * 7.0) * 0.55 + exp(-dd * 2.6) * 0.30) * uGlow * b;
    inner = mix(inner, eyeCol, body);
}

// A glowing line: happy and sad curves, and the spiral arms. The glow follows the line.
void addStroke(float d, float b, vec3 gradHere, inout vec3 inner) {
    if (b <= 0.0) return;
    float ad = abs(d);
    vec3 glowCol = mix(vec3(0.40, 0.72, 1.0), gradHere, uFill);
    inner += glowCol * (exp(-ad * 11.0) * 0.8 + exp(-ad * 3.4) * 0.35) * uGlow * b;
    float line = 1.0 - smoothstep(0.0, 0.03 + 0.02 * uOrb, ad);
    vec3 lineCol = mix(vec3(0.60, 0.86, 1.0), gradHere * 1.15, uFill);
    inner = mix(inner, lineCol, line * b);
}

// Light seen in the glass: a dim room with a softbox and a horizon.
vec3 studioEnv(vec3 d) {
    vec3 room = mix(vec3(0.035, 0.04, 0.09), vec3(0.20, 0.18, 0.32), smoothstep(-0.4, 0.9, d.y));
    vec2 b = d.xy - vec2(-0.55, 0.62);
    float box = exp(-(b.x * b.x * 10.0 + b.y * b.y * 22.0));
    float horizon = exp(-d.y * d.y * 70.0) * 0.12;
    return room + vec3(1.0, 0.96, 0.90) * box * 0.85 + vec3(0.6, 0.7, 1.0) * horizon;
}

// What the glass shows through itself: the backdrop, refracted, with a warm caustic.
vec3 backdrop(vec3 d) {
    vec3 c = mix(vec3(0.03, 0.03, 0.08), vec3(0.12, 0.10, 0.22), smoothstep(-0.6, 0.8, d.y));
    // the room's softbox seen from the far side of the marble, bright and inverted
    vec2 k = d.xy - vec2(0.50, -0.52);
    c += vec3(1.0, 0.94, 0.86) * exp(-dot(k, k) * 14.0) * 0.55;
    vec2 w = d.xy - vec2(0.12, -0.80);
    c += vec3(0.30, 0.16, 0.09) * exp(-dot(w, w) * 6.0) * 0.5;
    return c;
}

// Travelling light from the eyes. Kinds 1 to 5 and 8 are light; shapes (6, 7) are below.
float effectField(vec2 p, vec2 origin) {
    if (uEffect < 0.5 || (uEffect > 5.5 && uEffect < 7.5)) return 0.0;
    float E = 0.0;
    float r = length(p - origin);
    if (uEffect < 1.5) {
        float crest = pow(0.5 + 0.5 * sin(14.0 * r - uEffectT * 6.0), 3.0);
        E = crest * exp(-r * 1.9) * 1.6;
    } else if (uEffect < 2.5) {
        float th = atan(p.y, p.x);
        float rr = length(p);
        float phase = 2.0 * (th - uEffectW * uEffectT - 2.2 * (rr - 0.3));
        float arms = pow(0.5 + 0.5 * cos(phase), 4.0);
        E = arms * smoothstep(0.08, 0.3, rr) * smoothstep(1.1, 0.4, rr) * 2.4;
    } else if (uEffect < 3.5) {
        float x = dot(p - origin, normalize(uEffectDir));
        E = smoothstep(0.28, 0.0, abs(x - (uEffectT * 1.1 - 1.3)));
    } else if (uEffect < 4.5) {
        float a = atan(p.y - origin.y, p.x - origin.x);
        float petals = 0.5 + 0.5 * cos(6.0 * a + uEffectT * 0.8);
        float bloom = 0.15 + 0.6 * fract(uEffectT * 0.25);
        E = petals * smoothstep(0.22, 0.0, abs(r - bloom));
    } else if (uEffect < 5.5) {
        vec2 hd = vec2(-0.45, 0.36) + vec2(0.9, -0.72) * uEffectP.x;
        vec2 dc = normalize(vec2(0.8, -0.6));
        vec2 rel = p - hd;
        float along = dot(rel, dc);
        float perp = dot(rel, vec2(-dc.y, dc.x));
        float head = exp(-dot(rel, rel) * 40.0);
        float trail = exp(-perp * perp * 35.0) * smoothstep(-1.1, 0.0, along) * (1.0 - step(0.0, along));
        E = (head * 2.6 + trail * 2.4) * 1.6;
    } else {
        float a = atan(p.y - origin.y, p.x - origin.x);
        float growth = 1.3 * fract(uEffectT * 0.45);
        float rays = pow(0.5 + 0.5 * cos(14.0 * a - uEffectT * 2.0), 5.0);
        E = rays * exp(-pow(r - growth, 2.0) * 18.0) * 1.8;
    }
    return E * uEffectAmt;
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// Shape morph. The eyes' circle and the traced shape are both distance fields, so blending
// the two distances morphs one into the other. uEffectP.x is the morph, 0 (eyes) to 1 (shape).
// The shape is scaled to sit well inside the orb.
const float STAR_SCALE = 0.62;
const float CHEVRON_SCALE = 0.70;
const float EYE_RADIUS = 0.2;

vec4 morphFx(vec2 p, sampler2D tex, float S, bool withOutline) {
    float m = uEffectP.x;
    if (m < 0.002) return vec4(0.0);
    vec2 o = 0.5 * (uCL + uCR);
    vec2 q = (p - o) / S;
    vec4 t = texture(tex, clamp(q * 0.5 + 0.5, 0.0, 1.0));
    float sSil = (t.r - 0.5) * 2.0 * SHAPE_RANGE * S;
    float e = length(p - o) - EYE_RADIUS;
    float d = mix(e, sSil, m);
    float fill = 1.0 - smoothstep(-0.006, 0.006, d);
    if (!withOutline) return vec4(vec3(0.70, 0.91, 1.0), fill);
    // the chevron's black strokes: they appear once the morph is well under way
    float sOut = (t.g - 0.5) * 2.0 * SHAPE_RANGE * S;
    float line = (1.0 - smoothstep(-0.006, 0.006, sOut)) * clamp((m - 0.5) * 2.0, 0.0, 1.0);
    float a = max(fill * 0.45, line);
    return vec4(vec3(0.70, 0.91, 1.0), a);
}

vec4 starFx(vec2 p) { return morphFx(p, uStar, STAR_SCALE, false); }
vec4 chevronFx(vec2 p) { return morphFx(p, uChev, CHEVRON_SCALE, true); }

vec4 shapeFx(vec2 p) {
    if (uEffect > 5.5 && uEffect < 6.5) return starFx(p);
    if (uEffect > 6.5 && uEffect < 7.5) return chevronFx(p);
    return vec4(0.0);
}

vec4 shade(vec2 frag) {
    float s = min(uRes.x, uRes.y) * 0.4;
    vec2 p = (frag - 0.5 * uRes) / s;
    p = p / vec2(uSX, uSY) - uBodyOff;
    float r2 = dot(p, p);
    float r = sqrt(r2);
    float aa = 1.0 - smoothstep(0.996, 1.0, r);

    vec2 sp = p - vec2(0.0, -1.05);
    float sh = exp(-(sp.x * sp.x * 3.0 + sp.y * sp.y * 18.0)) * 0.3 * uShadow;
    vec3 shCol = vec3(0.18, 0.12, 0.30);

    vec3 col = vec3(0.0);
    if (aa > 0.0) {
        float z = sqrt(max(0.0, 1.0 - r2));
        vec3 N = vec3(p, z);
        vec3 I = vec3(0.0, 0.0, -1.0);
        vec2 wob = vec2(sin(uTime * 0.3) * 0.08, cos(uTime * 0.25) * 0.08);
        float warp = 1.3 * (1.0 + uMix * 0.8);

        // the contents of the orb are seen through the glass, bent by refraction
        vec3 Rr = refract(I, N, 1.0 / 1.46);
        vec3 Rg = refract(I, N, 1.0 / 1.48);
        vec3 Rb = refract(I, N, 1.0 / 1.50);
        vec3 grad = vec3(
            composite(p * 0.45 - Rr.xy * 0.9 + wob, p.y, warp).r,
            composite(p * 0.45 - Rg.xy * 0.9 + wob, p.y, warp).g,
            composite(p * 0.45 - Rb.xy * 0.9 + wob, p.y, warp).b);
        grad *= 0.78 + 0.32 * uEnergy + uBloom * 0.35 + uPulse * 0.25;
        float lum0 = dot(grad, vec3(0.299, 0.587, 0.114));
        grad = mix(vec3(lum0), grad, 1.15);

        vec3 Rt = refract(I, N, 1.0 / 1.5);
        vec3 glass = backdrop(Rt);
        vec3 inner = mix(glass, grad, uFill);

        float yc = -0.16 + 0.42 * p.x * p.x;
        float d = p.y - yc;
        float coreBand = exp(-d * d * 110.0) * uFill;
        float haloB = exp(-d * d * 13.2) * 0.25 * uFill;
        float below = smoothstep(-0.03, 0.10, -d);
        vec3 streakCol = mix(vec3(1.0, 0.820, 0.400), vec3(1.0, 0.549, 0.259), below);
        inner = mix(inner, streakCol, clamp(coreBand * 0.3 + haloB * 0.25, 0.0, 1.0));

        vec3 gradHere = composite(p * 0.45, p.y, warp);
        float dFL = fillD(p - uCL, uRL, uRotL, uWL);
        float dFR = fillD(p - uCR, uRR, uRotR, uWR);
        float fwL = uWL.x + uWL.y + uWL.z;
        float fwR = uWR.x + uWR.y + uWR.z;
        float m = clamp(uMergeK * 12.0, 0.0, 1.0);
        float dU = smin(dFL, dFR, uMergeK);
        addFill(dFL, uBL * fwL * (1.0 - m), gradHere, inner);
        addFill(dFR, uBR * fwR * (1.0 - m), gradHere, inner);
        addFill(dU, 0.5 * (uBL * fwL + uBR * fwR) * m, gradHere, inner);
        addStroke(strokeD(p - uCL, uRL, uAL), uBL * uWL.w, gradHere, inner);
        addStroke(strokeD(p - uCR, uRR, uAR), uBR * uWR.w, gradHere, inner);
        addFill(length(p - uDotC) - uDotR, uDotW, gradHere, inner);
        vec2 origin = 0.5 * (uCL + uCR);
        vec3 effCol = mix(vec3(0.50, 0.80, 1.0), gradHere, uFill);
        inner += effCol * effectField(p, origin) * 0.45 * uGlow * (1.0 - 0.5 * uOrb);
        col = inner;
        vec4 sh = shapeFx(p);
        col = mix(col, sh.rgb, sh.a);

        // the glass surface: Fresnel reflection of the room, a dark edge where light turns
        // back inside, and one small sharp highlight
        float F = 0.04 + 0.96 * pow(1.0 - z, 5.0);
        vec3 Rf = vec3(2.0 * z * p.x, 2.0 * z * p.y, 2.0 * z * z - 1.0);
        vec3 env = studioEnv(Rf);
        env = mix(env, env * 0.7 + vec3(0.25, 0.22, 0.20) * 0.3, uDeep);
        col = mix(col, env, clamp(F, 0.0, 1.0) * 0.8);
        float tir = smoothstep(0.72, 1.0, r) * 0.55;
        col *= 1.0 - tir * (1.0 - 0.6 * uDeep);

        float away = clamp((p.x * 0.6 - p.y * 0.8) / max(r, 1e-4), 0.0, 1.0);
        float band = exp(-((r - 0.8) * (r - 0.8)) * 1200.0) * away * 0.7 * uFill;
        col += band * vec3(1.0, 0.820, 0.450);

        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, vec3(lum), uDesat * 0.85);
        float warnAmt = uWarn * (0.8 + 0.2 * sin(uTime * 3.0));
        col = mix(col, vec3(0.961, 0.651, 0.137), clamp(warnAmt, 0.0, 1.0) * 0.55);
        col = mix(col, vec3(0.949, 0.392, 0.392), clamp(uDanger, 0.0, 1.0) * 0.6);
        col = mix(col, pow(col, vec3(1.35)) * 0.92, uDeep);

        vec3 L = normalize(vec3(-0.45, 0.55, 0.7));
        vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
        float glint = pow(max(dot(N, H), 0.0), 240.0) * 0.4;
        col += glint * vec3(1.0, 0.97, 0.92);
        col = clamp(col, 0.0, 1.0);
    }

    float cs = exp(-(p.x * p.x * 6.0 + (p.y + 1.12) * (p.y + 1.12) * 30.0)) * 0.6 * (1.0 - uShadow);
    vec3 outc = col * aa + shCol * sh * (1.0 - aa) + vec3(1.0, 0.820, 0.400) * cs * 0.55 * (1.0 - aa);
    float outa = clamp(aa + sh * (1.0 - aa) + cs * (1.0 - aa), 0.0, 1.0);
    return vec4(outc, outa);
}

void main() {
    vec4 px = (shade(gl_FragCoord.xy + vec2(-0.25, -0.25)) + shade(gl_FragCoord.xy + vec2(0.25, -0.25))
        + shade(gl_FragCoord.xy + vec2(-0.25, 0.25)) + shade(gl_FragCoord.xy + vec2(0.25, 0.25))) * 0.25;
    float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    px.rgb += (h - 0.5) * 2.0 / 255.0 * px.a;
    o = vec4(clamp(px.rgb, 0.0, px.a), px.a);
}`;
</script>

<script>
import { onMount, onDestroy } from 'svelte';
import { subscribeFrame } from '../../lib/aerolux/frameTicker.js';
import { createActivityEnvelope } from '../../lib/aerolux/airbot/airbotOrbEnvelope.js';
import { createSpring } from '../../lib/aerolux/airbot/airbotOrbSpring.js';
import { faceFor, createBlinker, createGazeDirector } from '../../lib/aerolux/airbot/airbotOrbFace.js';
import { composePose } from '../../lib/aerolux/airbot/airbotOrbPose.js';
import { onShapeTextures } from '../../lib/aerolux/airbot/airbotOrbShapeTex.js';
import { createIdleDirector, reactionFor } from '../../lib/aerolux/airbot/airbotOrbIdle.js';

let {
    status = 'idle',
    size = 56,
    waiting = false,
    impulses = 0,
    light = false,
    sleepAfter = 60,   // seconds with no input before the orb falls asleep (while idle)
} = $props();

const canvasPx = $derived(Math.round(size * 1.25));

const SPRING = {
    orb:    [6, 0.85], fill:   [5, 0.9],  width:  [7, 0.6],  height: [7, 0.6],
    tilt:   [8, 0.55], lift:   [7, 0.6],  spacing:[7, 0.7],  glow:   [5, 0.9],
    dim:    [5, 0.9],  merge:  [7, 0.6],  energy: [4, 1],    speed:  [4, 1],
    mix:    [4, 1],    desat:  [4, 1],    warn:   [4, 1],    danger: [4, 1],
    bloom:  [7, 0.5],  happy:  [8, 0.5],  sad:    [6, 0.6],
};

const start = faceFor('idle');
const springs = Object.fromEntries(
    Object.entries(SPRING).map(([k, [w, z]]) => [k, createSpring(start[k], { omega: w, zeta: z })])
);
const cur = Object.fromEntries(Object.entries(springs).map(([k, s]) => [k, s.value]));

const gSpX = createSpring(0, { omega: 16, zeta: 0.6 });
const gSpY = createSpring(0, { omega: 16, zeta: 0.6 });
const blinker = createBlinker();
const gazeDir = createGazeDirector();
const idle = createIdleDirector();

let canvas = $state(null);
let wrapEl = $state(null);
let gl = null, prog = null, buf = null, ctx2d = null;
let mode = 'gl';
const loc = {};
let pulse = 0, actLevel = 0, actWait = 0, time = 0, breathT = 0, beatT = 0;
let last = 0, unsub = null, prevStatus = null, blinkAmt = 0, lastPose = null;
const envelope = createActivityEnvelope();

const prefersStill = () =>
    document.body.classList.contains('motion-none') ||
    document.body.classList.contains('motion-reduced') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches;

// Sleep. With no input for sleepAfter seconds, and while idle, the orb falls asleep. Any
// input, or any status other than idle, wakes it.
let asleep = $state(false);
let lastInput = performance.now();

function noteInput() {
    lastInput = performance.now();
    if (asleep) asleep = false;
}

function onPointerMove(e) {
    noteInput();
    if (!wrapEl) return;
    const r = wrapEl.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    gazeDir.setPointer({
        x: (e.clientX - cx) / (r.width / 2),
        y: -(e.clientY - cy) / (r.height / 2),
    });
}

function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error('AirbotOrb shader:', gl.getShaderInfoLog(sh));
        return null;
    }
    return sh;
}

// Shape textures: blank until the traced logos are built in the background.
let starTex = null, chevTex = null;

function uploadShape(tex, size, data) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

function initGL() {
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return false;
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uTime', 'uEnergy', 'uMix', 'uDesat', 'uWarn', 'uDanger', 'uBloom', 'uPulse', 'uDeep', 'uShadow',
        'uFill', 'uOrb', 'uGlow', 'uSX', 'uSY', 'uBodyOff', 'uCL', 'uCR', 'uRL', 'uRR', 'uRotL', 'uRotR', 'uBL', 'uBR',
        'uWL', 'uWR', 'uDotC', 'uDotR', 'uDotW', 'uMergeK', 'uEffect', 'uEffectAmt', 'uEffectT', 'uEffectDir', 'uAL', 'uAR', 'uEffectW', 'uEffectP', 'uStar', 'uChev']) {
        loc[n] = gl.getUniformLocation(prog, n);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    starTex = gl.createTexture();
    chevTex = gl.createTexture();
    uploadShape(starTex, 1, new Uint8Array(4));
    uploadShape(chevTex, 1, new Uint8Array(4));
    onShapeTextures(t => {
        if (!gl) return;
        uploadShape(starTex, t.size, t.star);
        uploadShape(chevTex, t.size, t.chevron);
        canvas.dataset.dirty = '1';
    });
    return true;
}

function drawGL(pose) {
    const [eL, eR] = pose.eyes;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(loc.uRes, canvas.width, canvas.height);
    gl.uniform1f(loc.uTime, time);
    gl.uniform1f(loc.uEnergy, pose.energy + actWait * 0.15);
    gl.uniform1f(loc.uMix, pose.mix);
    gl.uniform1f(loc.uDesat, pose.desat);
    gl.uniform1f(loc.uWarn, pose.warn);
    gl.uniform1f(loc.uDanger, pose.danger);
    gl.uniform1f(loc.uBloom, pose.bloom);
    gl.uniform1f(loc.uPulse, pulse);
    gl.uniform1f(loc.uDeep, light ? 1 : 0);
    gl.uniform1f(loc.uShadow, light ? 1 : 0);
    gl.uniform1f(loc.uFill, pose.fill);
    gl.uniform1f(loc.uOrb, pose.orb);
    gl.uniform1f(loc.uGlow, pose.glow);
    gl.uniform1f(loc.uSX, pose.body.sx);
    gl.uniform1f(loc.uSY, pose.body.sy);
    gl.uniform2f(loc.uBodyOff, pose.body.dx, pose.body.dy);
    gl.uniform2f(loc.uCL, eL.c[0], eL.c[1]);
    gl.uniform2f(loc.uCR, eR.c[0], eR.c[1]);
    gl.uniform2f(loc.uRL, eL.rad[0], eL.rad[1]);
    gl.uniform2f(loc.uRR, eR.rad[0], eR.rad[1]);
    gl.uniform1f(loc.uRotL, eL.rot);
    gl.uniform1f(loc.uRotR, eR.rot);
    gl.uniform1f(loc.uBL, eL.bright * (1 - 0.7 * pose.dim));
    gl.uniform1f(loc.uBR, eR.bright * (1 - 0.7 * pose.dim));
    gl.uniform4f(loc.uWL, ...eL.w);
    gl.uniform4f(loc.uWR, ...eR.w);
    gl.uniform2f(loc.uDotC, pose.dot.c[0], pose.dot.c[1]);
    gl.uniform1f(loc.uDotR, pose.dot.r);
    gl.uniform1f(loc.uDotW, pose.dot.bright * (1 - 0.7 * pose.dim));
    gl.uniform1f(loc.uMergeK, pose.mergeK);
    gl.uniform2f(loc.uAL, eL.arc[0], eL.arc[1]);
    gl.uniform2f(loc.uAR, eR.arc[0], eR.arc[1]);
    gl.uniform1f(loc.uEffect, pose.effect.kind);
    gl.uniform1f(loc.uEffectAmt, pose.effect.amount);
    gl.uniform1f(loc.uEffectT, pose.effect.t);
    gl.uniform2f(loc.uEffectDir, pose.effect.dir[0], pose.effect.dir[1]);
    gl.uniform1f(loc.uEffectW, pose.effect.w ?? 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, starTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, chevTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(loc.uStar, 1);
    gl.uniform1i(loc.uChev, 2);
    gl.uniform3f(loc.uEffectP, pose.effect.p?.[0] ?? 0, pose.effect.p?.[1] ?? 0, pose.effect.p?.[2] ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function draw2d(pose) {
    const c = ctx2d, w = canvas.width, h = canvas.height;
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.4;
    c.clearRect(0, 0, w, h);
    c.save();
    c.beginPath();
    c.arc(cx, cy, R, 0, Math.PI * 2);
    c.clip();
    const body = c.createRadialGradient(cx, cy - R * 0.3, 0, cx, cy, R);
    if (pose.fill > 0.5) {
        body.addColorStop(0, '#ffd166');
        body.addColorStop(0.5, '#8e6bff');
        body.addColorStop(1, '#3a86ff');
    } else {
        body.addColorStop(0, '#2a2f5a');
        body.addColorStop(1, '#0c0f1c');
    }
    c.fillStyle = body;
    c.fillRect(cx - R, cy - R, R * 2, R * 2);
    c.shadowBlur = R * 0.5 * pose.glow;
    c.shadowColor = '#4fb3ff';
    c.fillStyle = pose.fill > 0.5 ? '#ffd166' : '#8fd4ff';
    for (const e of pose.eyes) {
        c.save();
        c.globalAlpha = Math.min(1, e.bright);
        c.translate(cx + e.c[0] * R, cy + e.c[1] * R);
        c.rotate(e.rot);
        c.beginPath();
        c.ellipse(0, 0, e.rad[0] * R, e.rad[1] * R, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
    }
    c.restore();
}

function frame(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    const still = prefersStill();
    if (!asleep && status === 'idle' && performance.now() - lastInput > sleepAfter * 1000) asleep = true;
    if (asleep && status !== 'idle') asleep = false;
    const face = faceFor(asleep ? 'sleep' : status);

    if (prevStatus === null) {
        prevStatus = status;
    } else if (status !== prevStatus) {
        const r = reactionFor(prevStatus, status);
        prevStatus = status;
        if (r) idle.react(r);
    }

    let moving = false;
    for (const k of Object.keys(springs)) {
        springs[k].step(face[k], dt);
        cur[k] = springs[k].value;
        if (!springs[k].settled(face[k])) moving = true;
    }

    const overlay = idle.update(dt, { idle: !still && face.gaze > 0.5, reactions: !still, effects: status === 'idle' });
    if (idle.move || idle.reaction) moving = true;

    const act = envelope.update(dt, { waiting, impulses });
    pulse = act.impulse;
    actLevel = act.level;
    actWait = act.wait;
    if (act.level > 0.005) moving = true;

    const gaze = gazeDir.update(dt, !still && face.gaze > 0.5);
    gSpX.step(gaze.x, dt);
    gSpY.step(gaze.y, dt);
    if (!gSpX.settled(gaze.x) || !gSpY.settled(gaze.y)) moving = true;

    blinkAmt = blinker.update(dt, !still && face.blink > 0.5);
    if (blinkAmt > 0) moving = true;

    time += dt * (still ? 0 : 0.2 + cur.speed + actLevel * 0.4);
    breathT += still ? 0 : dt;
    beatT += still ? 0 : dt * 2 * Math.PI * 1.6;

    if (still && !moving && !canvas.dataset.dirty) return;
    canvas.dataset.dirty = '';

    const breath = still ? 0 : 0.012 * Math.sin(breathT * 1.6) * (1 - cur.orb);
    const pose = composePose(cur, {
        blink: blinkAmt,
        beat: still ? 0.5 : 0.5 + 0.5 * Math.sin(beatT),
        gaze: { x: gSpX.value, y: gSpY.value },
        breath,
        overlay,
        prev: lastPose,
        dt,
    });
    lastPose = pose;
    if (mode === 'gl') drawGL(pose);
    else draw2d(pose);
}

$effect(() => {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvasPx * dpr);
    canvas.height = Math.round(canvasPx * dpr);
    canvas.dataset.dirty = '1';
});

onMount(() => {
    if (!initGL()) {
        mode = '2d';
        ctx2d = canvas.getContext('2d');
    }
    unsub = subscribeFrame(frame);
    window.addEventListener('pointermove', onPointerMove);
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, noteInput, { passive: true });
});

onDestroy(() => {
    unsub?.();
    window.removeEventListener('pointermove', onPointerMove);
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.removeEventListener(ev, noteInput);
    if (gl) {
        gl.deleteProgram(prog);
        gl.deleteBuffer(buf);
    }
});
</script>

<span class="orb-wrap" bind:this={wrapEl} style="width:{size}px;height:{size}px" aria-hidden="true">
    <canvas
        bind:this={canvas}
        class="orb-canvas"
        style="width:{canvasPx}px;height:{canvasPx}px"
    ></canvas>
    {#if asleep}
        <span class="zzz" style="font-size:{Math.round(size * 0.24)}px" aria-hidden="true">
            <span>z</span><span>z</span><span class="zz-big">Z</span>
        </span>
    {/if}
</span>

<style>
.orb-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}
.orb-canvas {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    pointer-events: none;
}
.zzz {
    position: absolute;
    right: -0.4em;
    top: -0.6em;
    width: 1.2em;
    height: 1.2em;
    pointer-events: none;
    color: #b3e8ff;
    font-weight: 600;
    line-height: 1;
}
.zzz span {
    position: absolute;
    left: 0;
    top: 0;
    opacity: 0;
    animation: zfloat 2.8s ease-in infinite;
}
.zzz span:nth-child(2) { animation-delay: 0.93s; }
.zzz span:nth-child(3) { animation-delay: 1.86s; }
.zz-big { font-size: 1.3em; }
@keyframes zfloat {
    0%   { opacity: 0; transform: translate(0, 0.4em) scale(0.6); }
    15%  { opacity: 0.9; }
    70%  { opacity: 0.7; }
    100% { opacity: 0; transform: translate(0.9em, -1.6em) scale(1.05); }
}
@media (prefers-reduced-motion: reduce) {
    .zzz span { animation: none; opacity: 0.7; }
}
</style>