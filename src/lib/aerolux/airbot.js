// src/lib/aerolux/airbot.js
// shared airbot helpers used by the Velocity panels.
import { findNearest } from './gradient.js';

export const AI_MODEL = 'Gemma_4_E4B_it-Q4';

export function colorToNearestPalette(r255, g255, b255, palette) {
    return findNearest([r255 * 63 / 255, g255 * 63 / 255, b255 * 63 / 255], palette, 'rgb');
}