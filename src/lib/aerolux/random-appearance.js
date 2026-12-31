// src/lib/aerolux/random-appearance.js
import { presetProfile } from './appearance-presets.js';

const random = (min, max) => min + Math.random() * (max - min);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const choose = items => items[Math.floor(Math.random() * items.length)];
const wrap = h => ((h % 360) + 360) % 360;

function hsl(h, s, l) {
    s /= 100; l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((wrap(h) / 60) % 2 - 1));
    const m = l - c / 2;
    const rgb = wrap(h) < 60 ? [c, x, 0] : wrap(h) < 120 ? [x, c, 0]
        : wrap(h) < 180 ? [0, c, x] : wrap(h) < 240 ? [0, x, c]
        : wrap(h) < 300 ? [x, 0, c] : [c, 0, x];
    return '#' + rgb.map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}

function luminance(hex) {
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}

function contrast(a, b) {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function generateAppearance(mode, requestedStyle = 'random') {
    const style = requestedStyle === 'random' ? choose(['solid', 'translucent', 'gradient']) : requestedStyle;
    const dark = mode === 'dark';
    for (let attempt = 0; attempt < 100; attempt++) {
        const hue = random(0, 360);
        const offsets = choose([[0, 18, 38], [0, -22, -42], [0, 12, 170]]);
        const chroma = random(8, 22);
        const level = dark ? random(8, 15) : random(90, 96);
        const colours = offsets.map((offset, i) => hsl(hue + offset, chroma,
            clamp(level + (dark ? i * 1.5 : -i * 1.5), 0, 100)));
        const text = dark ? '#f1f1ee' : '#17191c';
        const mutedText = dark ? '#b7bbc2' : '#50545c';
        const surface = hsl(hue, chroma * 0.75, dark ? level + 5 : level - 4);
        const accentH = Math.round(wrap(hue + choose([30, 45, 150, 180])));
        const saturation = Math.round(random(48, 76));
        let accentL = dark ? 62 : 40;
        let accent = hsl(accentH, saturation, accentL);
        while (contrast(accent, surface) < 3 && accentL > 15 && accentL < 90) {
            accentL += dark ? 2 : -2;
            accent = hsl(accentH, saturation, accentL);
        }
        const backgrounds = [...colours, surface];
        if (backgrounds.some(bg => contrast(text, bg) < 4.5 || contrast(mutedText, bg) < 4.5)
            || contrast(accent, surface) < 3) continue;
        const gradient = style === 'gradient' ? {
            type: choose(['linear', 'radial']), space: 'oklab', angle: Math.round(random(80, 160)),
            surfaces: 'tint', surfaceModes: { shell: 'tint', panels: 'tint', buttons: 'solid' },
            stops: colours.map((colour, i) => ({ colour, position: i * 50, opacity: 100 })),
        } : null;
        return {
            ...presetProfile('aero', mode), preset: 'custom', palette: null,
            customColours: { background: colours[0], surface, text, mutedText,
                border: hsl(hue, chroma * 0.6, dark ? level + 15 : level - 18) },
            accentH, saturation, accentL, gradient, transparency: style !== 'solid',
            glass: style === 'translucent' ? 35 : 50, blur: style === 'translucent' ? 115 : 100,
        };
    }
    return null;
}
