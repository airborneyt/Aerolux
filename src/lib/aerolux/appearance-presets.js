//src/lib/aerolux/appearance-presets.js
import { gradientCSS } from './theme-gradient.js';

// each palette has a light and dark surface colour
// the mode lists curate the variants shown in Settings while retaining both colours for saved profiles
const definitions = {
    aero:      ['#0c0f1c', '#f2ece0', 42, null],
    porcelain: ['#292b30', '#f2f0eb', 42, 18],
    silver:    ['#262a30', '#e6e9ed', 210, 15],
    pearl:     ['#302930', '#f1e9ed', 325, 22],
    carbon:    ['#000000', '#ededed', 0, 0],
    graphite:  ['#20242a', '#dce1e6', 215, 15],
    obsidian:  ['#100e17', '#e8e3f1', 265, 38],
    latte:     ['#30251e', '#f6ebdc', 30, 65],
    vanilla:   ['#332b1c', '#f7efcf', 45, 45],
    cream:     ['#302a21', '#f5eee0', 38, 35],
    macchiato: ['#29201e', '#f1e3d8', 35, 55],
    mocha:     ['#231b1a', '#eee0d5', 25, 65],
    espresso:  ['#1c1410', '#e8d6c4', 22, 65],
    frappe:    ['#2b252f', '#efe5ed', 315, 45],
    glacier:   ['#142b36', '#dceff3', 190, 65],
    cloud:     ['#29323e', '#e7edf5', 215, 38],
    mist:      ['#263338', '#dfece9', 170, 38],
    ice:       ['#132d3e', '#e0f3fa', 198, 70],
    midnight:  ['#101a35', '#e0e7f5', 225, 80],
    abyss:     ['#091b29', '#dcebf1', 205, 75],
    matrix:    ['#000803', '#ddefe0', 125, 90],
    rose:      ['#351f2a', '#f4e1e8', 340, 55],
    sage:      ['#253129', '#e2ebdf', 135, 38],
    lavender:  ['#28223b', '#eae3f6', 265, 55],
    scarlet:   ['#271014', '#f9e5e1', 355, 85],
    cherry:    ['#26111f', '#f6e2ed', 330, 75],
    olive:     ['#1c2216', '#ebedda', 78, 55],
    plum:      ['#29172e', '#efdeef', 290, 55],
};

export const GRADIENT_PRESETS = {
    sunrise: ['light', '#fff0d7', '#f4dce8', '#dceafb', 135],
    sunriseGlow: ['light', '#fff5cf', '#ffd7b8', '#f5d8e8', 115],
    lagoon: ['light', '#d9f1eb', '#dcecf9', '#e9e2f8', 120],
    blush: ['light', '#f8e0e5', '#f6e8d7', '#e7dff5', 145],
    aurora: ['dark', '#102b29', '#182345', '#321b3e', 135],
    dusk: ['dark', '#261b38', '#402538', '#17243b', 145],
    sunset: ['dark', '#351523', '#542a22', '#211b39', 125],
    abyssal: ['dark', '#071b29', '#103039', '#10152e', 120],
};

export function gradientPreset(id) {
    const data = GRADIENT_PRESETS[id];
    if (!data) return null;
    return { type: 'linear', space: 'oklab', angle: data[4], surfaces: 'tint',
        stops: data.slice(1, 4).map((colour, i) => ({ colour, position: i * 50, opacity: 100 })) };
}

for (const [id, [mode, first]] of Object.entries(GRADIENT_PRESETS)) {
    definitions[id] = [first, first, mode === 'light' ? 195 : 260, 60];
}

function channels(hex) {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ');
}

export const APPEARANCE_PALETTES = Object.fromEntries(
    Object.entries(definitions).map(([id, [dark, light]]) => [id, {
        dark: channels(dark), light: channels(light),
    }])
);

export const APPEARANCE_COLLECTIONS = {
    light: [
        { id: 'neutral', variants: ['aero', 'porcelain', 'silver', 'pearl'] },
        { id: 'coffee', variants: ['latte', 'vanilla', 'cream', 'macchiato'] },
        { id: 'cool', variants: ['glacier', 'cloud', 'mist', 'ice'] },
        { id: 'colour', variants: ['rose', 'sage', 'lavender', 'scarlet'] },
        { id: 'gradient', variants: ['sunrise', 'sunriseGlow', 'lagoon', 'blush'] },
    ],
    dark: [
        { id: 'neutral', variants: ['aero', 'carbon', 'graphite', 'obsidian'] },
        { id: 'coffee', variants: ['mocha', 'espresso', 'frappe', 'macchiato'] },
        { id: 'cool', variants: ['midnight', 'abyss', 'glacier', 'matrix'] },
        { id: 'colour', variants: ['cherry', 'olive', 'scarlet', 'plum'] },
        { id: 'gradient', variants: ['aurora', 'sunset', 'dusk', 'abyssal'] },
    ],
};

export function presetProfile(id, mode) {
    const definition = definitions[id];
    if (!definition) return null;
    return {
        preset: id,
        customName: null,
        palette: id === 'aero' ? null : id,
        accentH: id === 'aero' ? null : definition[2],
        accentL: null,
        saturation: definition[3],
        customColours: null,
        gradient: gradientPreset(id),
        transparency: !['carbon', 'graphite'].includes(id),
        glass: id === 'midnight' ? 65 : 50,
        blur: id === 'midnight' ? 125 : 100,
        corners: id === 'graphite' ? 75 : id === 'midnight' ? 115 : 100,
        borders: id === 'graphite' ? 65 : 50,
    };
}

export function previewColours(id, mode) {
    const definition = definitions[id];
    const gradient = gradientPreset(id);
    return {
        surface: gradient ? gradientCSS(gradient) : `rgb(${APPEARANCE_PALETTES[id][mode]})`,
        accent: `hsl(${id === 'aero' && mode === 'light' ? 210 : definition[2]}, ${definition[3] ?? 88}%, 58%)`,
    };
}
