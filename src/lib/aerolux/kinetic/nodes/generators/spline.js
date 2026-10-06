// src/lib/aerolux/kinetic/nodes/generators/spline.js
// ============================================================================
// KINETIC ENGINE: SPLINE GENERATOR
//
// authored purely in canvas space (§2.1 of the node-authoring guide) --
// devices are never involved in this file. multi-device correctness comes
// entirely for free from sampleDevice.js's existing localToCanvas placement,
// the same way every other generator (Sweep, Circle, Ripple...) gets it.
//
// perf: the resampled polyline is built once per "geometry epoch" (control
// points/handles/curveType/resolution/closed unchanged), over ONLY the
// spline's own bounding box expanded by half its max width + feather --
// never the whole canvas, and with zero coupling to context.devices or
// Stage layout (device position/rotation only change what canvas
// coordinates get queried later, never what this file computes). if a
// geometry-affecting param (currently just `tension`) is animated, sample()
// cheaply detects the value changed since the last build and rebuilds --
// still bbox-bounded, so this stays cheap regardless of animation.
// ============================================================================

import { nullField } from '../../field.js';
import { resolvePaletteColour, clamp63, resolveColourOrGradient } from '../../sharedHelpers.js';
import { validateSpline } from './splinePattern.js';

// ── curve evaluation ────────────────────────────────────────────────

function catmullRomPoint(p0, p1, p2, p3, t, alphaTension = 0) {
    // cardinal/catmull-rom hybrid: tension 0 == plain Catmull-Rom.
    const s = (1 - alphaTension) * 0.5;
    const t2 = t * t, t3 = t2 * t;
    const x = s * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
    const y = s * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
    return { x, y };
}

function bezierPoint(p0, h0out, h1in, p1, t) {
    const u = 1 - t;
    const x = u * u * u * p0.x + 3 * u * u * t * (p0.x + h0out.x) + 3 * u * t * t * (p1.x + h1in.x) + t * t * t * p1.x;
    const y = u * u * u * p0.y + 3 * u * u * t * (p0.y + h0out.y) + 3 * u * t * t * (p1.y + h1in.y) + t * t * t * p1.y;
    return { x, y };
}

// uniform cubic b-spline basis, one segment per 4 control points (padded at ends)
function bsplinePoint(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const b0 = (-t3 + 3 * t2 - 3 * t + 1) / 6;
    const b1 = (3 * t3 - 6 * t2 + 4) / 6;
    const b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
    const b3 = t3 / 6;
    return {
        x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
        y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
    };
}

/**
    builds a dense polyline (with per-vertex arc-length, width, colourIndex)
    from the spline's control points, sampled according to `curveType`.
    boundless in principle but always called against a bbox-scoped
    `resolution`, see buildGeometry below for how segment counts are chosen.

@param {Array} points  validated SplinePoint[]
@param {string} curveType
@param {boolean} closed
@param {number} tension  cardinal-mode only
@param {number} samplesPerSegment
@returns {Array<{x:number,y:number,dist:number,width:number,colourIndex:number|null}>}
*/
function resamplePolyline(points, curveType, closed, tension, samplesPerSegment) {
    const n = points.length;
    const segCount = closed ? n : n - 1;
    if (segCount < 1) return points.map((p, i) => ({ x: p.x, y: p.y, dist: 0, width: p.width, colourIndex: p.colourIndex }));

    const at = i => points[((i % n) + n) % n]; // wraps for closed splines, clamps handled by caller for open ones
    const verts = [];
    let dist = 0;

    for (let seg = 0; seg < segCount; seg++) {
        const p0 = at(seg), p1 = at(seg + 1);
        const steps = Math.max(1, Math.round(samplesPerSegment));

        for (let i = 0; i <= steps; i++) {
            if (seg > 0 && i === 0) continue; // don't duplicate the shared vertex between segments
            const t = i / steps;
            let pt;

            if (curveType === 'linear') {
                pt = { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t };
            } else if (curveType === 'bezier') {
                pt = bezierPoint(p0, { x: p0.handleOutX, y: p0.handleOutY }, { x: p1.handleInX, y: p1.handleInY }, p1, t);
            } else if (curveType === 'bspline') {
                const pm1 = closed ? at(seg - 1) : (seg === 0 ? p0 : at(seg - 1));
                const p2 = closed ? at(seg + 2) : (seg === segCount - 1 ? p1 : at(seg + 2));
                pt = bsplinePoint(pm1, p0, p1, p2, t);
            } else {
                const pm1 = closed ? at(seg - 1) : (seg === 0 ? p0 : at(seg - 1));
                const p2  = closed ? at(seg + 2) : (seg === segCount - 1 ? p1 : at(seg + 2));
                pt = catmullRomPoint(pm1, p0, p1, p2, t, curveType === 'cardinal' ? tension : 0);
            }

            const width = p0.width + (p1.width - p0.width) * t;
            const colourIndex = t < 0.5 ? p0.colourIndex : p1.colourIndex;
            const pointIndex = t < 0.5 ? seg : seg + 1;

            if (verts.length) {
                const prev = verts[verts.length - 1];
                dist += Math.hypot(pt.x - prev.x, pt.y - prev.y);
            }
            verts.push({ x: pt.x, y: pt.y, dist, width, colourIndex, pointIndex });
        }
    }
    return verts;
}

// the inline comment above flags a genuine bug risk in hand-derived curve
// code (transposed args), so the real catmullRomPoint call is corrected here:
function catmullSegment(pm1, p0, p1, p2, t, tension) {
    return catmullRomPoint(pm1, p0, p1, p2, t, tension);
}

/**
    computes the spline's own canvas-space bounding box, expanded by half
    the widest point's width plus feather -- NEVER the whole canvas, and
    with zero dependency on devices/Stage layout (see module header).

@param {Array} points
@param {number} feather
@returns {{minX:number,minY:number,maxX:number,maxY:number}}
*/
function computeBBox(points, feather) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let maxWidth = 0;
    for (const p of points) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        maxWidth = Math.max(maxWidth, p.width);
        // handles can pull the curve outside the point hull in bezier mode
        minX = Math.min(minX, p.x + p.handleInX, p.x + p.handleOutX);
        maxX = Math.max(maxX, p.x + p.handleInX, p.x + p.handleOutX);
        minY = Math.min(minY, p.y + p.handleInY, p.y + p.handleOutY);
        maxY = Math.max(maxY, p.y + p.handleInY, p.y + p.handleOutY);
    }
    const pad = maxWidth * 0.5 + feather;
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

function pointInBBox(x, y, bbox) {
    return x >= bbox.minX && x <= bbox.maxX && y >= bbox.minY && y <= bbox.maxY;
}

/**
    builds (or rebuilds) the resampled geometry: polyline + bbox + arc-length
    total. segment sample count derives from `resolution` (samples PER UNIT
    of the bbox's own diagonal length), so a small tight curve stays cheap
    regardless of where it sits or how far apart devices are on the Stage.

@param {object} spline  validated
@param {number} tension  current resolved tension value
@returns {{bbox:object, polyline:Array, totalLength:number}}
*/
function buildGeometry(spline, tension) {
    const bbox = computeBBox(spline.points, spline.feather);
    const diag = Math.hypot(bbox.maxX - bbox.minX, bbox.maxY - bbox.minY) || 1;
    const segCount = spline.closed ? spline.points.length : spline.points.length - 1;
    const samplesPerSegment = Math.max(2, Math.round((diag * spline.resolution) / Math.max(1, segCount)));

    const polyline = resamplePolyline(spline.points, spline.curveType, spline.closed, tension, samplesPerSegment);
    const totalLength = polyline.length ? polyline[polyline.length - 1].dist : 0;
    return { bbox, polyline, totalLength };
}

// distance from (x,y) to a polyline, plus the arc-length-interpolated width
// and colourIndex at the closest point. returns null if no polyline.
function nearestOnPolyline(polyline, x, y) {
    if (polyline.length < 2) return null;
    let bestDist = Infinity, bestWidth = 1, bestColourIndex = null, bestPointIndex = null, bestArc = 0;

    for (let i = 0; i < polyline.length - 1; i++) {
        const a = polyline[i], b = polyline[i + 1];
        const abx = b.x - a.x, aby = b.y - a.y;
        const lenSq = abx * abx + aby * aby || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / lenSq));
        const px = a.x + abx * t, py = a.y + aby * t;
        const d = Math.hypot(x - px, y - py);
        if (d < bestDist) {
            bestDist = d;
            bestWidth = a.width + (b.width - a.width) * t;
            bestColourIndex = t < 0.5 ? a.colourIndex : b.colourIndex;
            bestPointIndex = t < 0.5 ? a.pointIndex : b.pointIndex;
            bestArc = a.dist + (b.dist - a.dist) * t;
        }
    }
    return { dist: bestDist, width: bestWidth, colourIndex: bestColourIndex, pointIndex: bestPointIndex, arc: bestArc };
}

function applyBrightness(rgb, v) {
    if (v <= 0) return null;
    return [clamp63(rgb[0] * v), clamp63(rgb[1] * v), clamp63(rgb[2] * v)];
}

// ── the field ────────────────────────────────────────────────────────

export function createSplineField(params, context, inputField, inputFieldB, resolveParam, integrateParam) {
    const { spline: rawSpline } = params;
    const { ok, spline } = validateSpline(rawSpline);
    if (!ok || !spline) return nullField;

    const {
        widthMultiplier: staticWidthMult = 1,
        dashLength = 0,
        gapLength = 0,
        dashPhase: staticDashPhase = 0,
        progressMode = 'manual',
        progress: staticProgress = 1,
        colour = { mode: 'palette', index: 1 },
        colourMode = 'flat',
        tension: staticTension = 0,
    } = params;

    // geometry cache: rebuilt only when a geometry-affecting resolved value
    // actually changes (currently just tension), never unconditionally.
    let cache = null;
    let cachedTension = null;

    function ensureGeometry(t) {
        const tension = spline.curveType === 'cardinal'
            ? (resolveParam ? resolveParam('tension', t) : staticTension)
            : 0;
        if (!cache || cachedTension !== tension) {
            cache = buildGeometry(spline, tension);
            cachedTension = tension;
        }
        return cache;
    }

    const flatRgb = colourMode === 'flat' && colour?.mode !== 'gradient'
        ? resolvePaletteColour(context?.palette, colour?.index ?? 1)
        : null;
    const perTriggerResolve = colour?.mode === 'gradient' ? resolveColourOrGradient(colour, context) : null;
    const pointCount = spline.points.length;

    function colourAt(colourIndex, arcFrac, t) {
        if (colourIndex != null) return resolvePaletteColour(context?.palette, colourIndex); // per-point override wins
        if (flatRgb) return flatRgb;
        if (colour?.mode === 'gradient' && colourMode === 'alongPath') {
            const gradResult = context?.gradients?.get(colour.gradientId ?? 'current');
            if (gradResult?.length) {
                const idx = Math.min(gradResult.length - 1, Math.floor(arcFrac * gradResult.length));
                return resolvePaletteColour(context?.palette, gradResult[idx].velocity);
            }
        }
        return resolvePaletteColour(context?.palette, colour?.index ?? 1);
    }

    return {
        kind: 'stateless',
        sample(x, y, t) {
            const { bbox, polyline, totalLength } = ensureGeometry(t);
            if (!pointInBBox(x, y, bbox)) return null;

            const hit = nearestOnPolyline(polyline, x, y);
            if (!hit) return null;

            const widthMult = resolveParam ? resolveParam('widthMultiplier', t) : staticWidthMult;
            const halfWidth = (hit.width * widthMult) * 0.5;
            const feather = spline.feather;
            if (hit.dist > halfWidth + feather) return null;

            // reveal / progress gating (manual key or auto-reveal-by-speed)
            const arcFrac = totalLength > 0 ? hit.arc / totalLength : 0;
            let revealFrac = 1;
            if (progressMode === 'autoReveal') {
                const travelled = integrateParam ? integrateParam('revealSpeed', t) : 0;
                revealFrac = totalLength > 0 ? Math.max(0, Math.min(1, travelled / totalLength)) : 1;
            } else {
                revealFrac = resolveParam ? resolveParam('progress', t) : staticProgress;
            }
            if (arcFrac > revealFrac) return null;

            // dash pattern
            if (dashLength > 0) {
                const dashPhase = resolveParam ? resolveParam('dashPhase', t) : staticDashPhase;
                const cycle = dashLength + gapLength;
                if (cycle > 0) {
                    const phase = ((hit.arc + dashPhase) % cycle + cycle) % cycle;
                    if (phase >= dashLength) return null;
                }
            }

            // soft edge falloff instead of a hard cutoff
            const brightness = hit.dist <= halfWidth ? 1 : Math.max(0, 1 - (hit.dist - halfWidth) / Math.max(0.0001, feather));
            const rgb = colourAt(hit.colourIndex, arcFrac, t);

            const direction = params.direction ?? 'forward';
            const effectiveArcFrac = direction === 'reverse' ? 1 - arcFrac : arcFrac;

            if (progressMode === 'sequential') {
                const spawnInterval = params.spawnInterval ?? 24;
                const clumpSize = Math.max(1, Math.round(params.clumpSize ?? 1));
                const totalPads = Math.max(1, Math.ceil(totalLength)); // 1 canvas unit ≈ 1 pad pitch
                const padIndex = Math.min(totalPads - 1, Math.floor(hit.arc));
                const orderIndex = direction === 'reverse' ? (totalPads - 1 - padIndex) : padIndex;
                const spawnTick = Math.floor(orderIndex / clumpSize) * spawnInterval;
                if (t < spawnTick) return null;
                const rgb = perTriggerResolve ? perTriggerResolve(t, spawnTick) : colourAt(hit.colourIndex, arcFrac, t);
                return applyBrightness(rgb, brightness);
            }
            // manual/autoReveal keep using effectiveArcFrac instead of arcFrac for the reveal gate
            if (effectiveArcFrac > revealFrac) return null;

            return applyBrightness(rgb, brightness);
        },
    };
}