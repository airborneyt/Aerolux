// src/lib/aerolux/kinetic/nodes/utility/mask.js
import { clamp63 } from '../../sharedHelpers.js';

export function createMaskField(params, context, maskField, baseField) {
    return {
        kind: 'stateless',
        sample(x, y, t) {
            if (!baseField || !maskField) return null;

            const base = baseField.sample(x, y, t);
            const mask = maskField.sample(x, y, t);
            if (!base || !mask) return null;

            // luminance keeps coloured masks useful while preserving smooth gradients
            const opacity = (mask[0] * 0.2126 + mask[1] * 0.7152 + mask[2] * 0.0722) / 63;
            if (opacity <= 0) return null;
            return [
                clamp63(base[0] * opacity),
                clamp63(base[1] * opacity),
                clamp63(base[2] * opacity),
            ];
        },
    };
}
