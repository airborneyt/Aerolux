// src/stores/theme.svelte.js
import { settings, saveSetting } from './settings.svelte.js';

// resolved theme string ('dark' or 'light'). never 'system'
export function getResolvedMode() {
    if (settings.theme.mode !== 'system') return settings.theme.mode;

    if (typeof window === 'undefined') return 'dark';

    return window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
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
}

export function applyTransparency() {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('no-transparency', settings.theme.transparency === false);
}

export async function loadTheme() {
    applyTheme();
}

export async function setMode(mode) {
    // apply first, persist second
    settings.theme.mode = mode;
    applyTheme();
    await saveSetting('theme.mode', mode);
}

export async function setAccentH(h) {
    const value = Math.round(h);
    settings.theme.accentH = value;
    applyTheme();
    document.documentElement.style.setProperty('--accent-h', String(value));
    await saveSetting('theme.accentH', value);
}

export async function resetAccent() {
    settings.theme.accentH = null;
    applyTheme();
    document.documentElement.style.setProperty(
        '--accent-h',
        String(getResolvedAccentH())
    );
    await saveSetting('theme.accentH', null);
}
