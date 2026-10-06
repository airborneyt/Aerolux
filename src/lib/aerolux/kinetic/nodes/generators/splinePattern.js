// src/lib/aerolux/kinetic/nodes/generators/splinePattern.js
// spline pattern validator + defaults, same posture as notePattern.js:
// fatal shape problems reject the whole thing; per-point problems drop
// just that point rather than the whole curve.

export const SPLINE_PATTERN_VERSION = 1;

export function newSplinePointId() {
    const c = globalThis.crypto;
    return `sp_${c?.randomUUID ? c.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 14)}`;
}

export function defaultSplinePoint(x, y) {
    return {
        id: newSplinePointId(),
        x, y,
        width: 1,
        colourIndex: null, // null = inherit the node's global colour
        handleInX: -0.6, handleInY: 0,
        handleOutX: 0.6, handleOutY: 0,
        handleMode: 'mirrored', // 'mirrored' | 'broken'
    };
}

export function defaultSpline() {
    return {
        version: SPLINE_PATTERN_VERSION,
        closed: false,
        curveType: 'linear', // 'linear' | 'catmullRom' | 'cardinal' | 'bezier' | 'bspline'
        resolution: 12,       // samples per canvas-unit of arc length, within the bbox
        feather: 0.15,        // default soft-edge width, canvas units
        points: [defaultSplinePoint(1, 1), defaultSplinePoint(4, 4)],
    };
}

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const CURVE_TYPES = ['linear', 'catmullRom', 'cardinal', 'bezier', 'bspline'];
const HANDLE_MODES = ['mirrored', 'broken'];

/** @returns {string|null} reason, or null when valid */
function validatePoint(p) {
    if (!p || typeof p !== 'object') return 'point is not an object';
    if (typeof p.id !== 'string' || !p.id) return 'missing point id';
    if (!isNum(p.x) || !isNum(p.y)) return 'x and y must be finite numbers';
    if (!isNum(p.width) || p.width <= 0) return 'width must be > 0';
    if (p.colourIndex != null && !(Number.isInteger(p.colourIndex) && p.colourIndex >= 0 && p.colourIndex <= 127)) {
        return 'colourIndex must be null or an integer 0-127';
    }
    for (const k of ['handleInX', 'handleInY', 'handleOutX', 'handleOutY']) {
        if (!isNum(p[k])) return `${k} must be a finite number`;
    }
    if (!HANDLE_MODES.includes(p.handleMode)) return 'invalid handleMode';
    return null;
}

/**
    validates a whole spline. never throws.

@param {*} s
@returns {{ok:boolean, errors:Array<{pointId?:string,reason:string}>, spline:object|null}}
*/
export function validateSpline(s) {
    const errors = [];
    if (!s || typeof s !== 'object') return { ok: false, errors: [{ reason: 'spline is not an object' }], spline: null };
    if (s.version !== SPLINE_PATTERN_VERSION) errors.push({ reason: `unsupported spline version ${s.version}` });
    if (!CURVE_TYPES.includes(s.curveType)) errors.push({ reason: 'invalid curveType' });
    if (!Array.isArray(s.points)) errors.push({ reason: 'points must be an array' });
    if (errors.length) return { ok: false, errors, spline: null };

    const seen = new Set();
    const accepted = [];
    for (const p of s.points) {
        let reason = validatePoint(p);
        if (!reason && seen.has(p.id)) reason = 'duplicate point id';
        if (reason) { errors.push({ pointId: p?.id, reason }); continue; }
        seen.add(p.id);
        accepted.push(p);
    }

    if (accepted.length < 2) {
        // fatal: a spline with fewer than 2 usable points can't be curved at all.
        return { ok: false, errors: [...errors, { reason: 'fewer than 2 valid points' }], spline: null };
    }

    const resolution = isNum(s.resolution) && s.resolution > 0 ? s.resolution : defaultSpline().resolution;
    const feather = isNum(s.feather) && s.feather >= 0 ? s.feather : defaultSpline().feather;

    return {
        ok: errors.length === 0,
        errors,
        spline: {
            version: SPLINE_PATTERN_VERSION,
            closed: !!s.closed,
            curveType: s.curveType,
            resolution,
            feather,
            points: accepted,
        },
    };
}