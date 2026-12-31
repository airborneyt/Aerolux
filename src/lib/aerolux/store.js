// src/lib/aerolux/store.js
// shared Tauri store instances for the whole app
// import from here rather than creating new LazyStore instances elsewhere

import { LazyStore } from '@tauri-apps/plugin-store';

export const presetsStore = new LazyStore('presets.json');

export const settingsStore = new LazyStore('settings.json');
export const impressionsStore = new LazyStore('impressions.json', { autoSave: false });