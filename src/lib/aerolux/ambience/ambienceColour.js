// src/lib/aerolux/ambience/ambienceColour.js
// device RGB63 (0..63 per channel, sRGB-encoded) <-> hex for colour inputs

export function rgb63ToHex([r, g, b]) {
    const to8 = v => Math.round((Math.min(63, Math.max(0, v)) / 63) * 255).toString(16).padStart(2, '0');
    return `#${to8(r)}${to8(g)}${to8(b)}`;
}

export function hexToRgb63(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    const to63 = v => Math.round((v / 255) * 63);
    return [to63((n >> 16) & 255), to63((n >> 8) & 255), to63(n & 255)];
}

export function rgb63ToCss([r, g, b]) {
    return `rgb(${Math.round((r / 63) * 255)}, ${Math.round((g / 63) * 255)}, ${Math.round((b / 63) * 255)})`;
}
