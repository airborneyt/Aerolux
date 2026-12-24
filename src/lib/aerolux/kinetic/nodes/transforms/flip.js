// src/lib/aerolux/kinetic/nodes/transforms/flip.js
import { transformField, nullField } from '../../field.js';

export function flipPoint(x, y, { flipX = true, flipY = false, diagonal = 'none', pivotX = 0, pivotY = 0 } = {}) {
    let dx = x - pivotX;
    let dy = y - pivotY;
    if (flipX) dx = -dx;
    if (flipY) dy = -dy;
    if (diagonal === 'main') {
        [dx, dy] = [dy, dx];
    } else if (diagonal === 'anti') {
        [dx, dy] = [-dy, -dx];
    }
    return { x: pivotX + dx, y: pivotY + dy };
}

export function createFlipField(params, context, inputField, inputFieldB, resolveParam) {
    if (!inputField) return nullField;
    const { flipX = true, flipY = false, diagonal = 'none' } = params;
    return transformField(inputField, (x, y, t) => {
        const pivotX = resolveParam ? resolveParam('pivotX', t) ?? 4.5 : params.pivotX ?? 4.5;
        const pivotY = resolveParam ? resolveParam('pivotY', t) ?? 4.5 : params.pivotY ?? 4.5;
        return flipPoint(x, y, { flipX, flipY, diagonal, pivotX, pivotY });
    });
}
