// src/lib/aerolux/kinetic/colourMath.js
// MAIN ENGINE FILE

export function rgb63ToHsl(r, g, b) {
    const rn = r / 63, gn = g / 63, bn = b / 63;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;

    if (max === min) return { h: 0, s: 0, l };

    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

    let h;
    if (max === rn)      h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else                 h = (rn - gn) / d + 4;
    h /= 6;

    return { h, s, l };
}

function hue2rgb(p, q, t) {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
}

export function hslToRgb63(h, s, l) {
    if (s === 0) {
        const v = Math.round(l * 63);
        return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [
        Math.round(hue2rgb(p, q, h + 1 / 3) * 63),
        Math.round(hue2rgb(p, q, h) * 63),
        Math.round(hue2rgb(p, q, h - 1 / 3) * 63),
    ];
}