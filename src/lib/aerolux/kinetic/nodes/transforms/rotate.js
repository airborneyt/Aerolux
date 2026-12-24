// src/lib/aerolux/kinetic/nodes/transforms/rotate.js
import { rotateField, nullField } from "../../field";

export function createRotateField(params, context, inputField, inputFieldB, resolveParam) {
    if (!inputField) return nullField;
    const { pivotX = 0, pivotY = 0 } = params;
    const degreesArg = resolveParam ? (t) => resolveParam('degrees', t) : (params.degrees ?? 0);
    return rotateField(inputField, degreesArg, { x: pivotX, y: pivotY });
}