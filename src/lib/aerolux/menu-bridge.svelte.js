// src/lib/aerolux/menu-bridge.svelte.js
// listens for native menu events (file → new/open/save/save as) and
// app-exit-requested events from rust, routes them into projects.svelte.js,
// and owns the "unsaved changes?" confirmation flow shared by both.
//
// call initMenuBridge() once, near app startup (after loadRecents()).

import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { exit } from '@tauri-apps/plugin-process';
import { navigate } from '../../stores/router.svelte.js';
import { projects, saveProject, saveProjectAs, loadProjectFile } from '../../stores/projects.svelte.js';
import { markCleanExit } from './crash-recovery.svelte.js';


export const unsavedPrompt = $state({
  open:    false,
  pending: null,
});

let resolvePrompt = null;

function askToSave(trigger) {
  return new Promise(resolve => {
    unsavedPrompt.pending = trigger;
    unsavedPrompt.open    = true;
    resolvePrompt = resolve;
  });
}

export function resolveUnsavedPrompt(choice) {
  unsavedPrompt.open    = false;
  unsavedPrompt.pending = null;
  resolvePrompt?.(choice);
  resolvePrompt = null;
}

async function guardUnsavedChanges(trigger) {
  if (!projects.isDirty) return 'discard';

  const choice = await askToSave(trigger);
  if (choice === 'save') {
    const ok = await saveProject();
    return ok ? 'discard' : 'cancel'; // save failed → treat as cancel
  }
  return choice;
}


let openingExternalPath = null;

async function openExternalProject(path) {
  if (typeof path !== 'string' || !path.toLowerCase().endsWith('.alx')) return;
  if (openingExternalPath === path) return;
  openingExternalPath = path;
  try {
    const result = await guardUnsavedChanges('open');
    if (result === 'cancel') return;
    await loadProjectFile(path);
  } catch (error) {
    console.error('failed to open project file', error);
  } finally {
    openingExternalPath = null;
  }
}

export function initMenuBridge() {
  listen('app:open-project', (event) => {
    openExternalProject(event.payload);
  });
  invoke('take_pending_open_file')
    .then((path) => { if (path) openExternalProject(path); })
    .catch(() => {});

  listen('menu:new', async () => {
    const result = await guardUnsavedChanges('new');
    if (result === 'cancel') return;
    navigate('home', 'newProject');
  });

  listen('menu:open', async () => {
    const result = await guardUnsavedChanges('open');
    if (result === 'cancel') return;
    navigate('home', 'openProject');
  });

  listen('menu:save', () => {
    saveProject();
  });

  listen('menu:save-as', () => {
    saveProjectAs();
  });

  listen('app:exit-requested', async () => {
      const result = await guardUnsavedChanges('exit');
      if (result === 'cancel') return;
      await markCleanExit();
      await invoke('confirm_quit');
      await exit(0);
    });

  $effect.root(() => {
    $effect(() => {
      const hasProject = projects.activeEditor !== null;
      invoke('set_save_menu_enabled', { enabled: hasProject }).catch(() => {});
    });
  });
}