// src/lib/aerolux/kinetic/nodes/transforms/mirror.js
import { transformField, nullField } from '../../field.js';
import { t } from '../../../../../stores/locale.svelte.js';

export const MIRROR_PREVIEW_SIZE = 8;
export const MIRROR_PREVIEW_PROBE = [[1, 1], [2, 1], [3, 1], [1, 2], [1, 3]];

export function mirrorPoint(x, y, { mode, keep = 'low', divisions = 6, axisDeg = 0, pivotX = 0, pivotY = 0 }) {
    if (mode === 'horizontal') {
        const d = x - pivotX;
        return { x: pivotX + (keep === 'high' ? Math.abs(d) : -Math.abs(d)), y };
    }
    if (mode === 'vertical') {
        const d = y - pivotY;
        return { x, y: pivotY + (keep === 'high' ? Math.abs(d) : -Math.abs(d)) };
    }
    const n = Math.max(2, 2 * Math.round(divisions / 2));
    const seg = (2 * Math.PI) / n;
    const axis = (axisDeg * Math.PI) / 180;
    const dx = x - pivotX, dy = y - pivotY;
    const r = Math.hypot(dx, dy);
    const theta = Math.atan2(dy, dx) - axis;
    const k = Math.floor(theta / seg);
    let t = theta - k * seg;
    if (((k % 2) + 2) % 2 === 1) t = seg - t;
    const a = t + axis;
    return { x: pivotX + r * Math.cos(a), y: pivotY + r * Math.sin(a) };
}

export function createMirrorField(params, context, inputField, inputFieldB, resolveParam) {
    if (!inputField) return nullField;
    const { mode = 'horizontal', keep = 'low', divisions = 6 } = params;
    return transformField(inputField, (x, y, t) => {
        const pivotX  = resolveParam ? resolveParam('pivotX', t) : params.pivotX ?? 4.5;
        const pivotY  = resolveParam ? resolveParam('pivotY', t) : params.pivotY ?? 4.5;
        const axisDeg = resolveParam ? resolveParam('axisAngle', t) : params.axisAngle ?? 0;
        return mirrorPoint(x, y, { mode, keep, divisions, axisDeg, pivotX, pivotY });
    });
}

export function describeMirror({ mode, keep, divisions }) {
    if (mode === 'radial') return t('kinetic.mirror.slices', { count: 2 * Math.round(divisions / 2) });
    if (mode === 'vertical') return t(keep === 'high' ? 'kinetic.mirror.bottomOntoTop' : 'kinetic.mirror.topOntoBottom');
    return t(keep === 'high' ? 'kinetic.mirror.rightOntoLeft' : 'kinetic.mirror.leftOntoRight');
}