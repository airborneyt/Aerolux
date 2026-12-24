// src/stores/settings.svelte.js
import { settingsStore } from "../lib/aerolux/store.js";

export const settings = $state({
  theme: {
    mode: "dark",
    accentH: null,
    transparency: true
  },
  motion: {
    tier: "motion-full"
  },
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
    theme: { mode: 'dark', accentH: null, transparency: true },
    motion: { tier: 'motion-full' },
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
    'sound', 'haptics', 'ost', 'paths', 'updates', 'locale', 'launchpad',
  ];
  const values = await Promise.all(keys.map(key => settingsStore.get(key)));
  const [
    theme, motion, activity, editor, vram, constants,
    sound, haptics, ost, paths, updates, localePref, launchpad,
  ] = values;

  if (theme) settings.theme = { ...settings.theme, ...theme };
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

  pendingRoots.add(root);
  scheduleSettingsFlush();

  return value;
}
