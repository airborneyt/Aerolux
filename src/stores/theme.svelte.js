// src/stores/theme.svelte.js
import { settings, saveSetting } from './settings.svelte.js';

export { APPEARANCE_PALETTES, APPEARANCE_COLLECTIONS, previewColours } from '../lib/aerolux/appearance-presets.js';
import { APPEARANCE_PALETTES, presetProfile } from '../lib/aerolux/appearance-presets.js';
import { defaultAppearanceProfiles, resolvedAppearanceMode } from './settings.svelte.js';
import { gradientCSS, solidGradient, interpolateGradient } from '../lib/aerolux/theme-gradient.js';
import { generateAppearance } from '../lib/aerolux/random-appearance.js';

let transitionFrame = 0;
let transitionSequence = 0;
let displayedGradient = null;

function currentGradient() {
    return JSON.parse(JSON.stringify(settings.theme.gradient || solidGradient(getAppearanceColours().background)));
}

function clearGradientTransition() {
    cancelAnimationFrame(transitionFrame);
    transitionFrame = 0;
    displayedGradient = null;
    delete document.body.dataset.appearanceTransition;
    delete document.body.dataset.gradientMorph;
    const style = document.documentElement.style;
    for (const key of ['--animated-theme-gradient', '--animated-tint-gradient', '--previous-theme-gradient', '--previous-gradient-opacity']) style.removeProperty(key);
}

async function transitionAppearance(update) {
    const sequence = ++transitionSequence;
    const from = displayedGradient || currentGradient();
    cancelAnimationFrame(transitionFrame);
    const reduced = settings.motion.tier !== 'motion-full'
        || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    await update();
    if (sequence !== transitionSequence) return;
    if (reduced) { clearGradientTransition(); return; }
    const to = currentGradient();
    const style = document.documentElement.style;
    const differentShape = from.type !== to.type;
    document.body.dataset.appearanceTransition = 'true';
    if (differentShape) {
        document.body.dataset.gradientMorph = 'true';
        style.setProperty('--previous-theme-gradient', gradientCSS(from));
    } else {
        delete document.body.dataset.gradientMorph;
    }
    const duration = settings.motion.tier === 'motion-full' ? 360 * (settings.motion.speed ?? 100) / 100 : 0;
    let start;
    function frame(now) {
        if (sequence !== transitionSequence) return;
        start ??= now;
        const progress = Math.min(1, (now - start) / duration);
        const eased = progress * progress * (3 - 2 * progress);
        displayedGradient = differentShape ? to : interpolateGradient(from, to, eased);
        style.setProperty('--animated-theme-gradient', gradientCSS(displayedGradient));
        style.setProperty('--animated-tint-gradient', gradientCSS(displayedGradient, true));
        if (differentShape) style.setProperty('--previous-gradient-opacity', String(1 - eased));
        if (progress < 1) transitionFrame = requestAnimationFrame(frame);
        else clearGradientTransition();
    }
    frame(performance.now());
}

export function getAppearancePreset(mode = resolvedAppearanceMode(settings.theme.mode)) {
    return settings.theme.profiles[mode]?.preset ?? 'custom';
}

export function isCustomized(mode) {
    const profile = settings.theme.profiles[mode];
    const defaults = presetProfile(profile?.preset, mode);
    return !defaults || Object.entries(defaults).some(([key, value]) => JSON.stringify(profile[key]) !== JSON.stringify(value));
}

function hexFromChannels(channels) {
    return '#' + channels.split(',').map(v => Number(v.trim()).toString(16).padStart(2, '0')).join('');
}

export function getAppearanceColours() {
    const theme = settings.theme;
    const mode = getResolvedMode();
    const palette = APPEARANCE_PALETTES[theme.palette || 'aero'];
    const background = hexFromChannels(palette[mode]);
    const text = theme.palette === 'matrix' && mode === 'dark' ? '#b9efc7' : mode === 'dark' ? '#ebe7de' : '#1a1713';
    const surface = '#' + [1, 3, 5].map(i => {
        const base = parseInt(background.slice(i, i + 2), 16);
        const foreground = parseInt(text.slice(i, i + 2), 16);
        return Math.round(base * 0.85 + foreground * 0.15).toString(16).padStart(2, '0');
    }).join('');
    return {
        background, surface, text, mutedText: mode === 'dark' ? '#a6a6a6' : '#555555',
        border: mode === 'dark' ? '#41434c' : '#c8c4bb',
        ...theme.customColours,
    };
}

export function setCustomColour(key, colour) {
    if (!['background', 'surface', 'text', 'mutedText', 'border'].includes(key) || !/^#[0-9a-f]{6}$/i.test(colour)) return;
    return saveSetting('theme.customColours', { ...getAppearanceColours(), [key]: colour.toLowerCase() });
}

export async function startCustomAppearance() {
    const mode = getResolvedMode();
    const theme = settings.theme;
    const profile = {
        ...presetProfile('aero', mode), preset: 'custom', palette: null,
        customColours: mode === 'dark'
            ? { background: '#000000', surface: '#202020', text: '#ffffff', mutedText: '#aaaaaa', border: '#404040' }
            : { background: '#ffffff', surface: '#eeeeee', text: '#171717', mutedText: '#555555', border: '#c0c0c0' },
        accentH: 0, saturation: 0, accentL: mode === 'dark' ? 58 : 52,
    };
    await saveSetting('theme', { ...theme, profiles: { ...theme.profiles, [mode]: profile }, ...profile });
    applyTheme();
}

export async function randomizeAppearance(style = 'random') {
    const mode = getResolvedMode();
    const profile = generateAppearance(mode, style);
    if (!profile) return false;
    await transitionAppearance(async () => {
        const theme = settings.theme;
        await saveSetting('theme', { ...theme, ...profile, profiles: { ...theme.profiles, [mode]: profile } });
        applyTheme();
    });
    return true;
}

export async function saveAppearanceCopy(name) {
    const label = name.trim().slice(0, 48);
    if (!label) return;
    const mode = getResolvedMode();
    const theme = settings.theme;
    const profile = { ...theme.profiles[mode], preset: 'custom', customName: label };
    const entry = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 9), mode, name: label, profile };
    await saveSetting('theme', {
        ...theme, ...profile, profiles: { ...theme.profiles, [mode]: profile },
        savedAppearances: [...theme.savedAppearances, entry],
    });
}

export async function useSavedAppearance(id) {
    const theme = settings.theme;
    const entry = theme.savedAppearances.find(item => item.id === id);
    if (!entry) return;
    const mode = theme.mode === 'system' ? 'system' : entry.mode;
    const profiles = { ...theme.profiles, [entry.mode]: { ...entry.profile } };
    return transitionAppearance(async () => {
        await saveSetting('theme', { ...theme, mode, profiles, ...profiles[resolvedAppearanceMode(mode)] });
        applyTheme();
    });
}

export function deleteSavedAppearance(id) {
    return saveSetting('theme.savedAppearances', settings.theme.savedAppearances.filter(item => item.id !== id));
}

export function getAccentLightness() {
    return settings.theme.accentL ?? (getResolvedMode() === 'dark' ? 58 : 52);
}

export function getAccentSaturation() {
    return settings.theme.saturation ?? (getResolvedMode() === 'dark' ? 88 : 85);
}

export async function setAppearancePreset(id, mode) {
    const profile = presetProfile(id, mode);
    if (!profile || !['light', 'dark'].includes(mode)) return;
    const theme = settings.theme;
    const profiles = { ...theme.profiles, [mode]: profile };
    const nextMode = theme.mode === 'system' ? 'system' : mode;
    const update = async () => {
        await saveSetting('theme', { ...theme, profiles, mode: nextMode, ...profiles[resolvedAppearanceMode(nextMode)] });
        applyTheme();
    };
    if (theme.mode === 'system' && resolvedAppearanceMode(theme.mode) !== mode) return update();
    return transitionAppearance(update);
}

export async function refreshAppearanceMode(mode = settings.theme.mode) {
    const theme = settings.theme;
    await saveSetting('theme', { ...theme, mode, ...theme.profiles[resolvedAppearanceMode(mode)] });
    applyTheme();
}

export async function resetAppearance() {
    const profiles = defaultAppearanceProfiles();
    await saveSetting('theme', {
        mode: 'dark', ...profiles.dark, profiles, savedAppearances: settings.theme.savedAppearances, windowTransparency: 0, density: 'comfortable', scale: 100,
    });
    await saveSetting('motion', { tier: 'motion-full', speed: 100 });
    document.body.classList.remove('motion-reduced', 'motion-none');
    document.body.classList.add('motion-full');
    applyTheme();
}

// resolved theme string ('dark' or 'light'). never 'system'
export function getResolvedMode() {
    return resolvedAppearanceMode(settings.theme.mode);
}

export function getResolvedAccentH() {
    if (settings.theme.accentH !== null) return settings.theme.accentH;
    return getResolvedMode() === 'dark' ? 42 : 210;
}

export function applyTheme() {
    document.body.classList.remove('dark', 'light');

    if (settings.theme.mode !== 'system') {
        document.body.classList.add(settings.theme.mode);
    }

    document.documentElement.style.setProperty(
        '--accent-h',
        String(getResolvedAccentH())
    );
    applyTransparency();
    const root = document.documentElement.style;
    const theme = settings.theme;
    const palette = APPEARANCE_PALETTES[theme.palette];
    if (palette && !theme.customColours) {
        document.body.dataset.palette = theme.palette;
        document.body.dataset.paletteMode = getResolvedMode();
        document.body.style.setProperty('--palette-rgb', palette[getResolvedMode()]);
    } else {
        delete document.body.dataset.palette;
        delete document.body.dataset.paletteMode;
        document.body.style.removeProperty('--palette-rgb');
    }
    if (theme.customColours) {
        const { background, surface, text, mutedText, border } = getAppearanceColours();
        document.body.dataset.customColours = 'true';
        document.body.style.setProperty('--custom-bg-rgb', [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16)).join(', '));
        document.body.style.setProperty('--custom-text', text);
        document.body.style.setProperty('--custom-surface', surface);
        document.body.style.setProperty('--custom-muted-text', mutedText);
        document.body.style.setProperty('--custom-border', border);
    } else {
        delete document.body.dataset.customColours;
        for (const key of ['--custom-bg-rgb', '--custom-text', '--custom-surface', '--custom-muted-text', '--custom-border']) document.body.style.removeProperty(key);
    }
    const set = (name, value) => root.setProperty(name, String(value));
    if (theme.gradient?.stops?.length >= 2) {
        document.body.dataset.gradient = theme.gradient.surfaces || 'tint';
        set('--theme-gradient', gradientCSS(theme.gradient));
        set('--surface-gradient', theme.gradient.surfaces === 'custom'
            ? gradientCSS(theme.gradient.surfaceGradient || theme.gradient)
            : gradientCSS(theme.gradient, theme.gradient.surfaces !== 'inherit'));
        for (const group of ['shell', 'panels', 'buttons']) {
            const mode = theme.gradient.surfaceModes?.[group] ?? (group === 'buttons' ? 'solid' : theme.gradient.surfaces);
            const image = mode === 'solid' ? 'none' : mode === 'custom'
                ? gradientCSS(theme.gradient.surfaceGradient || theme.gradient)
                : gradientCSS(theme.gradient, mode === 'tint');
            const animated = mode === 'tint' ? 'var(--animated-tint-gradient, ' + image + ')'
                : mode === 'inherit' ? 'var(--animated-theme-gradient, ' + image + ')' : image;
            set('--' + group + '-gradient', animated);
        }
    } else {
        delete document.body.dataset.gradient;
        root.removeProperty('--theme-gradient');
        root.removeProperty('--surface-gradient');
        for (const group of ['shell', 'panels', 'buttons']) root.removeProperty('--' + group + '-gradient');
    }
    if (theme.saturation == null) root.removeProperty('--user-accent-s');
    else set('--user-accent-s', `${theme.saturation}%`);
    if (theme.accentL == null) root.removeProperty('--user-accent-l');
    else set('--user-accent-l', `${theme.accentL}%`);
    set('--glass-offset', ((theme.glass ?? 50) - 50) / 200);
    set('--blur-scale', (theme.blur ?? 100) / 100);
    set('--corner-scale', (theme.corners ?? 100) / 100);
    set('--border-scale', (theme.borders ?? 50) / 50);
    set('--density-scale', theme.density === 'compact' ? 0.8 : 1);
    set('--ui-scale', (theme.scale ?? 100) / 100);
    set('--motion-scale', (settings.motion.speed ?? 100) / 100);
    set('--window-transparency', theme.transparency === false ? 0 : (theme.windowTransparency ?? 0));
}

export function applyTransparency() {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('no-transparency', settings.theme.transparency === false);
}

export async function loadTheme() {
    applyTheme();
}

export async function setMode(mode) {
    await transitionAppearance(() => refreshAppearanceMode(mode));
}

export async function setAccentH(h) {
    const value = Math.round(h);
    settings.theme.accentH = value;
    applyTheme();
    document.documentElement.style.setProperty('--accent-h', String(value));
    await saveSetting('theme.accentH', value);
}

export async function resetAccent() {
    const mode = resolvedAppearanceMode(settings.theme.mode);
    const original = presetProfile(getAppearancePreset(mode), mode) ?? presetProfile('aero', mode);
    await saveSetting('theme.accentH', original.accentH);
    await saveSetting('theme.saturation', original.saturation);
    await saveSetting('theme.accentL', original.accentL);
    applyTheme();
    document.documentElement.style.setProperty(
        '--accent-h',
        String(getResolvedAccentH())
    );
}
