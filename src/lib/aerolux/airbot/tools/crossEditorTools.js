// src/lib/aerolux/airbot/tools/crossEditorTools.js
// cross-editor gradient creation, navigation and registration
// services via ctx.services, failures return {ok:false, reason}

export const ALGORITHMS = Object.freeze(['rgb', 'lab', 'hsl', 'vivid', 'stepped']);
export const EASINGS = Object.freeze([
    'linear', 'easeIn', 'easeOut', 'sCurve', 'cubicIn', 'cubicOut',
    'sineIn', 'sineOut', 'sineBoth', 'expoIn', 'expoOut', 'bounce', 'elastic',
]);
const MAX_STOPS = 16;
const MAX_STEPS = 32;
const PALETTE_MAX = 127;

export function normaliseGradientSpec(args) {
    const stops = args?.stops;
    if (!Array.isArray(stops) || stops.length < 2 || stops.length > MAX_STOPS) {
        return { error: `stops must be an array of 2 to ${MAX_STOPS} entries.` };
    }
    for (const s of stops) {
        if (!Number.isFinite(s?.pos) || s.pos < 0 || s.pos > 1) return { error: 'every stop needs a pos between 0 and 1.' };
        if (!Number.isInteger(s?.ci) || s.ci < 1 || s.ci > PALETTE_MAX) return { error: `every stop needs a palette index ci from 1 to ${PALETTE_MAX}; got ${JSON.stringify(s?.ci)}. Call get_palette to look up valid indices.` };
    }
    const algorithm = args.algorithm ?? 'rgb';
    if (!ALGORITHMS.includes(algorithm)) return { error: `algorithm must be one of ${ALGORITHMS.join(', ')}.` };
    const easing = args.easing ?? 'linear';
    if (!EASINGS.includes(easing)) return { error: `easing must be one of ${EASINGS.join(', ')}.` };
    const steps = args.steps ?? 16;
    if (!Number.isInteger(steps) || steps < 2 || steps > MAX_STEPS) return { error: `steps must be an integer from 2 to ${MAX_STEPS}.` };
    const hslDir = args.hslDir ?? 'shortest';
    if (!['shortest', 'longest'].includes(hslDir)) return { error: 'hslDir must be shortest or longest.' };
    const hueShift = args.hueShift ?? 0;
    if (!Number.isFinite(hueShift)) return { error: 'hueShift must be a number.' };

    return {
        value: {
            stops: stops.map(s => ({ pos: s.pos, ci: s.ci })),
            algorithm, easing, steps, hslDir, hueShift,
        },
    };
}

export function createGradient(args, ctx) {
    const services = ctx.services;
    if (!services?.buildGradient || !services.gradients) {
        return { ok: false, reason: 'Gradient creation is not available in this session.' };
    }
    const spec = normaliseGradientSpec(args);
    if (spec.error) return { ok: false, reason: spec.error };

    const velocities = services.buildGradient(spec.value);
    if (!Array.isArray(velocities) || !velocities.length) {
        return { ok: false, reason: 'The gradient could not be built from these stops.' };
    }

    const gradientId = `airbot_${services.gradients.size + 1}_${Date.now().toString(36)}`;
    services.gradients.set(gradientId, { spec: spec.value, result: velocities, registered: false });
    return { gradientId, steps: velocities.length, algorithm: spec.value.algorithm };
}

export function registerGradientForKinetic(args, ctx) {
    const services = ctx.services;
    if (!services?.registerGradient || !services.gradients) {
        return { ok: false, reason: 'Gradient registration is not available in this session.' };
    }
    if (services.canRegister === false) {
        return { ok: false, reason: 'Registration is only available in the main Autonomous loop, not in a branch.' };
    }
    const entry = services.gradients.get(args?.gradientId);
    if (!entry) return { ok: false, reason: `No gradient "${args?.gradientId}" was created in this run.` };

    services.registerGradient(args.gradientId, entry.result);
    entry.registered = true;
    return { gradientId: args.gradientId, registered: true };
}

// navigation ui request
export function switchToVelocity() {
    return { navigate: 'velocity' };
}

export function switchToKinetic() {
    return { navigate: 'kinetic' };
}