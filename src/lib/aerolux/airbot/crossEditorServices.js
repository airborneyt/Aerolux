// src/lib/aerolux/airbot/crossEditorServices.js
// production wiring for cross-editor services
// this needs the velocity and kinetic editor stores
// buildGradient however is pure 

import { editor } from '../../../stores/velocity.svelte.js';
import { registerGradient } from '../../../stores/kinetic.svelte.js';
import { buildGradient } from '../velocity/gradient.js';
import { rgbToLab } from '../velocity/palette.js';

const NO_TINT = { ci: null, str: 0, fade: null };
const NO_ENVELOPE = { shape: 'none', attack: 0.2, release: 0.2, floor: 0 };

export function productionCrossEditorServices() {
    return {
        buildGradient(spec) {
            const labCache = editor.paletteLabCache ?? editor.palette.map(c => rgbToLab(c.r, c.g, c.b));
            const stops = spec.stops.map((s, i) => ({ id: i, pos: s.pos, ci: s.ci }));
            return buildGradient(
                stops, editor.palette, spec.algorithm, spec.easing, spec.steps,
                NO_TINT, NO_ENVELOPE, true, spec.hueShift, spec.hslDir, labCache,
            );
        },
        registerGradient,
    };
}
