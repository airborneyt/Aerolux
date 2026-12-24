//// src/lib/aerolux/kinetic/nodes/temporal/timeRemap.js
// "pinch": speed-curve warping time before upstream field; speed varies per repeating window

import { timeMapField, nullField } from "../../field";

function easeCurve(type, p, pinchAmount) {
    switch (type) {
        case 'easeIn':    return p * p;
        case 'easeOut':   return 1 - (1 - p) * (1 - p);
        case 'easeInOut': return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        case 'pinch':     return p + pinchAmount * Math.sin(2 * Math.PI * p) * 0.15;
        default:          return p; // 'linear'
    }
}

export function createTimeRemapField(params, context, inputField, inputFieldB, resolveParam) {
    if (!inputField) return nullField;
    const { curveType = 'pinch', pinchAmount = 0.5, period = 192 } = params;
    const per = Math.max(period, 1);

    return timeMapField(inputField, (t) => {
        const amount = resolveParam ? resolveParam('pinchAmount', t) : pinchAmount;
        const cycleIndex = Math.floor(t / per);
        const phase = (t - cycleIndex * per) / per; // 0..1 within this window
        const warpedPhase = easeCurve(curveType, phase, amount);
        return cycleIndex * per + warpedPhase * per;
    });
}