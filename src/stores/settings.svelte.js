// src/stores/settings.svelte.js
import { settingsStore } from "../lib/aerolux/store.js";
import { presetProfile } from '../lib/aerolux/appearance-presets.js';
import { normalizeGradient } from '../lib/aerolux/theme-gradient.js';

const PROFILE_KEYS = ['preset', 'customName', 'palette', 'accentH', 'accentL', 'saturation', 'customColours', 'gradient', 'transparency', 'glass', 'blur', 'corners', 'borders'];

export function resolvedAppearanceMode(mode) {
  return mode === 'system' ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : mode;
}

export function defaultAppearanceProfiles() {
  return { light: presetProfile('aero', 'light'), dark: presetProfile('aero', 'dark') };
}

function initialiseAppearanceProfiles(loadedTheme) {
  if (loadedTheme?.profiles?.light && loadedTheme?.profiles?.dark) {
    settings.theme.profiles = Object.fromEntries(['light', 'dark'].map(mode => [mode, {
      ...presetProfile('aero', mode), ...loadedTheme.profiles[mode],
      gradient: normalizeGradient(loadedTheme.profiles[mode].gradient),
    }]));
  } else {
    const profiles = defaultAppearanceProfiles();
    if (loadedTheme) {
      const current = Object.fromEntries(PROFILE_KEYS.filter(k => k !== 'preset' && k in loadedTheme).map(k => [k, loadedTheme[k]]));
      const legacyPreset = { '225:80': 'midnight', '185:72': 'glacier', '215:15': 'graphite' }[`${loadedTheme.accentH}:${loadedTheme.saturation}`];
      const preset = loadedTheme.palette || legacyPreset || (loadedTheme.accentH == null && loadedTheme.saturation == null ? 'aero' : 'custom');
      profiles[resolvedAppearanceMode(settings.theme.mode)] = { ...profiles.dark, ...current, preset };
    }
    settings.theme.profiles = profiles;
  }
  Object.assign(settings.theme, settings.theme.profiles[resolvedAppearanceMode(settings.theme.mode)]);
}

export const settings = $state({
  theme: {
    mode: "dark",
    accentH: null,
    accentL: null,
    customColours: null,
    transparency: true,
    windowTransparency: 0,
    palette: null,
    preset: 'aero',
    customName: null,
    savedAppearances: [],
    profiles: defaultAppearanceProfiles(),
    saturation: null,
    glass: 50,
    blur: 100,
    corners: 100,
    borders: 50,
    density: 'comfortable',
    scale: 100,
  },
  motion: {
    tier: "motion-full",
    speed: 100,
  },
  ui: { expanded: {} },
  activity: {
    enabled: true,
  },
  editor: {
    customPalette: null,
    velocitySteps: 16,
    velocityAlgorithm: 'rgb',
    velocityEasing: 'linear',
    kineticBpm: 120,
    kineticTimeDiv: 96,
    kineticDuration: 768,
    kineticDefaultOutput: true,
  },
  kinetic: {
    bpm: 120,
    duration: 768,
    timeDiv: 96,
  },
  vram: null,
  constants: {
    defaultEditor: null,
    maxRecentProjects: 200,
  },
  sound: {
    enabled: true,
    master: 1.0,
    ost: 0.5,
    sfx: 1.0,
    notifications: 1.0,
  },
  haptics: {
    enabled: true,
  },
  ost: {
    enabled: true,
    pack: "default",
  },
  paths: {
    lastProjectDir: null,
  },
  updates: { skippedVersion: null },
  locale: {
    preference: "system",
  },
  launchpad: {
    model: null,
    firmware: null,
  },
});

function defaultSettings() {
  return {
    theme: { mode: 'dark', accentH: null, accentL: null, customColours: null, transparency: true, windowTransparency: 0, palette: null, preset: 'aero', customName: null, savedAppearances: [], profiles: defaultAppearanceProfiles(), saturation: null,
      glass: 50, blur: 100, corners: 100, borders: 50, density: 'comfortable', scale: 100 },
    motion: { tier: 'motion-full', speed: 100 },
    ui: { expanded: {} },
    activity: { enabled: true },
    editor: {
      customPalette: null, velocitySteps: 16, velocityAlgorithm: 'rgb',
      velocityEasing: 'linear', kineticBpm: 120, kineticTimeDiv: 96,
      kineticDuration: 768, kineticDefaultOutput: true,
    },
    kinetic: { bpm: 120, duration: 768, timeDiv: 96 },
    vram: null,
    constants: { defaultEditor: null, maxRecentProjects: 200 },
    sound: { enabled: true, master: 1, ost: 0.5, sfx: 1, notifications: 1 },
    haptics: { enabled: true },
    ost: { enabled: true, pack: 'default' },
    paths: { lastProjectDir: null },
    updates: { skippedVersion: null },
    locale: { preference: 'system' },
    launchpad: { model: null, firmware: null },
  };
}

const pendingRoots = new Set();
const SETTINGS_FLUSH_MS = 150;
let flushTimer = null;
let flushPromise = null;

function scheduleSettingsFlush() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushSettings().catch(() => { /* best effort; the next saveSetting reschedules */ });
  }, SETTINGS_FLUSH_MS);
}

export function flushSettings() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (flushPromise) return flushPromise;

  flushPromise = (async () => {
    try {
      while (pendingRoots.size > 0) {
        const roots = [...pendingRoots];
        pendingRoots.clear();
        try {
          await Promise.all(roots.map(root => settingsStore.set(root, settings[root])));
          await settingsStore.save?.();
        } catch (err) {
          for (const root of roots) pendingRoots.add(root);
          throw err;
        }
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
      }
    } finally {
      flushPromise = null;
    }
  })();

  return flushPromise;
}

export async function resetSettings() {
  const defaults = defaultSettings();
  for (const key of Object.keys(defaults)) {
    settings[key] = defaults[key];
    pendingRoots.add(key);
  }
  scheduleSettingsFlush();
  await settingsStore.set('ai', null);
  await flushSettings();
  // best-effort keychain cleanup
  try {
    void import('@tauri-apps/api/core')
      .then(m => m.invoke('delete_airbot_api_key'))
      .catch(() => {});
  } catch { /* keychain unavailable */ }
  return settings;
}

export async function loadSettings() {
  const keys = [
    'theme', 'motion', 'activity', 'editor', 'vram', 'constants',
    'sound', 'haptics', 'ost', 'paths', 'updates', 'locale', 'launchpad', 'ui',
  ];
  const values = await Promise.all(keys.map(key => settingsStore.get(key)));
  const [
    theme, motion, activity, editor, vram, constants,
    sound, haptics, ost, paths, updates, localePref, launchpad, ui,
  ] = values;

  if (theme) settings.theme = { ...settings.theme, ...theme };
  if (theme?.savedAppearances) settings.theme.savedAppearances = theme.savedAppearances.map(entry => ({
    ...entry, profile: { ...entry.profile, gradient: normalizeGradient(entry.profile.gradient) },
  }));
  initialiseAppearanceProfiles(theme);
  if (motion) settings.motion = { ...settings.motion, ...motion };
  if (activity) settings.activity = { ...settings.activity, ...activity };
  if (editor) settings.editor = { ...settings.editor, ...editor };
  if (vram !== null && vram !== undefined) settings.vram = vram;
  if (constants) settings.constants = { ...settings.constants, ...constants };
  if (sound) settings.sound = { ...settings.sound, ...sound };
  if (haptics) settings.haptics = { ...settings.haptics, ...haptics };
  if (ost) settings.ost = { ...settings.ost, ...ost };
  if (paths) settings.paths = { ...settings.paths, ...paths };
  if (updates) settings.updates = { ...settings.updates, ...updates };
  if (localePref) settings.locale = { ...settings.locale, ...localePref };
  if (launchpad) settings.launchpad = { ...settings.launchpad, ...launchpad };
  if (ui) settings.ui = { ...settings.ui, ...ui };

  return settings;
}

export async function saveSetting(path, value) {
  const parts = path.split(".");
  const root = parts[0];

  let target = settings;

  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (!target[key] || typeof target[key] !== 'object') {
      target[key] = {};
    }
    target = target[key];
  }

  target[parts[parts.length - 1]] = value;

  // Individual appearance adjustments belong to the currently resolved mode.
  if (parts.length === 2 && root === 'theme' && PROFILE_KEYS.includes(parts[1]) && settings.theme.profiles) {
    const mode = resolvedAppearanceMode(settings.theme.mode);
    settings.theme.profiles[mode][parts[1]] = value;
  }

  pendingRoots.add(root);
  scheduleSettingsFlush();

  return value;
}
