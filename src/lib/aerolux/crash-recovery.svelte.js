// src/lib/aerolux/crash-recovery.svelte.js
// session.json: { cleanExit: boolean }
// autosave.json: single-slot snapshot of the dirty project, or null

import { setImpressionsProject } from './impressions/index.js';
import { projectIdOrNew } from './impressions/schema.js';
import { t } from '../../stores/locale.svelte.js';
import { LazyStore } from '@tauri-apps/plugin-store';
import { editor } from '../../stores/velocity.svelte.js';
import { kinetic } from '../../stores/kinetic.svelte.js';
import { navigate } from '../../stores/router.svelte.js';
import { projects } from '../../stores/projects.svelte.js';
import { emitter } from './aerolux-init.svelte.js';
import {
  serializeVelocityState,
  deserializeVelocityState,
} from './project-velocity.js';
import {
  serializeKineticState,
  deserializeKineticState,
} from './project-kinetic.js';
import { applyKineticProjectState } from '../../stores/kinetic.svelte.js';

const sessionStore  = new LazyStore('session.json');
const autosaveStore = new LazyStore('autosave.json');

const AUTOSAVE_DEBOUNCE_MS = 3000;


export const recoveryPrompt = $state({
  open: false,
  data: null,
});

let resolveRecoveryChoice = null;

export function resolveRecoveryPrompt(choice) {
  recoveryPrompt.open = false;
  resolveRecoveryChoice?.(choice);
  resolveRecoveryChoice = null;
}

// writes cleanExit:false immediately; if the process dies before markCleanExit(), this detects it
export async function markSessionStart() {
  await sessionStore.set('cleanExit', false);
  await sessionStore.save?.();
}

export async function markCleanExit() {
  await sessionStore.set('cleanExit', true);
  await sessionStore.save?.();
  await clearAutosave();
}

async function wasCleanExit() {
  const val = await sessionStore.get('cleanExit');
  return val === true;
}


let autosaveTimer = null;

// serialises autosave writes so overlapping writes cannot land out of order
let autosaveChain = Promise.resolve();
let autosaveEpoch = 0;

function buildAutosavePayload() {
  const type = projects.activeEditor;
  if (type !== 'velocity' && type !== 'kinetic') return null;
  return {
    type,
    name:         projects.currentName,
    originalPath: projects.currentPath,
    createdAt:    projects.currentCreatedAt,
    impressionsProjectId: projects.impressionsProjectId,
    savedAt:      Date.now(),
    velocity:     serializeVelocityState(editor),
    kinetic:      serializeKineticState(kinetic),
  };
}

async function writeAutosave() {
  const epoch = autosaveEpoch;
  try {
    autosaveChain = autosaveChain.then(async () => {
      if (epoch !== autosaveEpoch) return;
      if (!projects.isDirty) return;
      const payload = buildAutosavePayload();
      if (!payload) return;
      await autosaveStore.set('snapshot', payload);
      await autosaveStore.save?.();
    }).catch(() => { /* autosave is best effort */ });
    await autosaveChain;
  } catch { /* autosave is best effort */ }
}

export async function clearAutosave() {
  autosaveEpoch++;
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  autosaveChain = autosaveChain.then(async () => {
    await autosaveStore.set('snapshot', null);
    await autosaveStore.save?.();
  }).catch(() => { /* autosave cleanup is best effort */ });
  await autosaveChain;
}

function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  if (!projects.isDirty) return;
  autosaveTimer = setTimeout(() => {
    try {
      void writeAutosave();
    } catch { /* autosave is best effort */ }
  }, AUTOSAVE_DEBOUNCE_MS);
}

export function startAutosaveWatcher() {
  emitter.on('gradient:change', scheduleAutosave);
  emitter.on('kinetic:change', scheduleAutosave);
}


function applyRecoveredSnapshot(snapshot) {
  // older snapshots may contain only one section. apply whichever
  // sections exist so recovery of an old file cannot wipe the other
  // editor back to its defaults by accident
  if (snapshot.velocity) {
    Object.assign(editor, deserializeVelocityState(snapshot.velocity));
  }
  if (snapshot.kinetic) {
    applyKineticProjectState(deserializeKineticState(snapshot.kinetic));
  }
  projects.currentPath      = null; // force save as
  projects.activeEditor     = snapshot.type === 'kinetic' ? 'kinetic' : 'velocity';
  projects.currentName      = snapshot.name ?? t('projects.recoveredName');
  projects.currentCreatedAt = snapshot.createdAt ?? Date.now();
  projects.impressionsProjectId = projectIdOrNew(snapshot.impressionsProjectId ?? snapshot.wrappedProjectId);
  setImpressionsProject(projects.impressionsProjectId);
  projects.isDirty          = true;
}


export async function initCrashRecovery() {
  const cleanExit = await wasCleanExit();
  if (cleanExit) {
    await clearAutosave();
    return;
  }

  const snapshot = await autosaveStore.get('snapshot');
  if (!snapshot) return;

  const choice = await new Promise(resolve => {
    recoveryPrompt.data = snapshot;
    recoveryPrompt.open = true;
    resolveRecoveryChoice = resolve;
  });

  if (choice === 'restore') {
    applyRecoveredSnapshot(snapshot);
    navigate(snapshot.type === 'kinetic' ? 'kinetic' : 'velocity');
  }

  await clearAutosave();
}