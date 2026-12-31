// src/stores/projects.svelte.js
// orchestration layer for .alx project files. ties together:
//   - project-velocity.js / project-kinetic.js (serialisation)
//   - project-io.js (Tauri file I/O, dialogs)
//   - recents.json (Tauri store, via recentsStore below)
//   - settings.svelte.js (lastProjectDir, maxRecentProjects)
//   - editor.svelte.js (the live Velocity state being saved/loaded)
//   - aerolux-init.svelte.js's emitter (dirty tracking)

import { LazyStore } from '@tauri-apps/plugin-store';
import { editor } from './velocity.svelte.js';
import { emitter } from '../lib/aerolux/aerolux-init.svelte.js';
import { settings, saveSetting } from './settings.svelte.js';
import { navigate } from './router.svelte.js';
import { showToast } from '../lib/aerolux/toast.js';
import { t } from './locale.svelte.js';
import {
  defaultVelocityState,
  serializeVelocityState,
  deserializeVelocityState,
  isValidVelocityState,
} from '../lib/aerolux/project-velocity.js';
import { buildVelocityThumbnail, buildKineticThumbnail } from '../lib/aerolux/project-thumbnail.js';
import { kinetic, resetKineticState, applyKineticProjectState } from './kinetic.svelte.js';
import {
  serializeKineticState,
  deserializeKineticState,
  isValidKineticState,
} from '../lib/aerolux/project-kinetic.js';
import {
  pickOpenPath,
  pickSavePath,
  readProjectFile,
  writeProjectFile,
  basenameFromPath,
  dirnameFromPath,
} from '../lib/aerolux/project-io.js';
import { trackImpressionsEvent, setImpressionsProject } from '../lib/aerolux/impressions/index.js';
import { projectIdOrNew } from '../lib/aerolux/impressions/schema.js';

const recentsStore = new LazyStore('recents.json');
const RECENTS_KEY = 'recents';


export const projects = $state({
  currentPath:      null,
  activeEditor:     null,  
  currentName:      t('projects.untitled'),
  impressionsProjectId: null,
  currentCreatedAt: null,    // preserved across re-saves; set on new/open
  isDirty:          false,
  recents:          [],     
});

// load-time state replacement must not count as a user edit
let loadingProject = false;

// bumped on every user edit so a save can tell whether the document
// changed while its write was in flight (see writeCurrentProjectTo)
let editRevision = 0;
let implicitProject = false;

// with no project open, an edit silently starts an implicit Velocity project

emitter.on('gradient:change', () => {
  if (loadingProject) return;
  editRevision++;
  if (projects.activeEditor === null) {
    projects.activeEditor     = 'velocity';
    projects.currentPath      = null;
    projects.currentName      = t('projects.untitled');
    projects.currentCreatedAt = null;
    implicitProject = true;
    projects.impressionsProjectId = projectIdOrNew(null);
    setImpressionsProject(projects.impressionsProjectId);
  }
  projects.isDirty = true;
});

emitter.on('kinetic:change', () => {
  if (loadingProject) return;
  editRevision++;
  if (projects.activeEditor === null) {
    projects.activeEditor     = 'kinetic';
    projects.currentPath      = null;
    projects.currentName      = t('projects.untitled');
    projects.currentCreatedAt = null;
    implicitProject = true;
    projects.impressionsProjectId = projectIdOrNew(null);
    setImpressionsProject(projects.impressionsProjectId);
  }
  projects.isDirty = true;
});


export async function loadRecents() {
  const list = await recentsStore.get(RECENTS_KEY);
  projects.recents = Array.isArray(list) ? list : [];
  return projects.recents;
}

async function persistRecents() {
  await recentsStore.set(RECENTS_KEY, projects.recents);
  await recentsStore.save?.();
}

async function upsertRecent({ path, name, activeEditor, thumbnail, touchModified }) {
  const now = Date.now();
  const existingIdx = projects.recents.findIndex(r => r.path === path);

  const base = existingIdx !== -1
    ? projects.recents[existingIdx]
    : { path, name, activeEditor, thumbnail, modifiedAt: now, lastOpenedAt: now, pinned: false };

  const entry = {
    ...base,
    name,
    activeEditor,
    thumbnail,
    lastOpenedAt: now,
    modifiedAt: touchModified ? now : base.modifiedAt,
  };

  const next = existingIdx !== -1
    ? projects.recents.toSpliced(existingIdx, 1, entry)
    : [entry, ...projects.recents];

  projects.recents = evictOverCap(next);
  await persistRecents();
}

function evictOverCap(list) {
  const cap = settings.constants?.maxRecentProjects ?? 200;
  if (list.length <= cap) return list;

  const pinned   = list.filter(r => r.pinned);
  const unpinned = list.filter(r => !r.pinned)
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);

  const keepUnpinned = unpinned.slice(0, Math.max(0, cap - pinned.length));
  // re-merge in original relative order rather than re-sorting here
  // display-side sorting is the caller's responsibility.
  const keepPaths = new Set([...pinned.map(r => r.path), ...keepUnpinned.map(r => r.path)]);
  return list.filter(r => keepPaths.has(r.path));
}

export async function togglePinRecent(path) {
  const idx = projects.recents.findIndex(r => r.path === path);
  if (idx === -1) return;
  projects.recents = projects.recents.toSpliced(idx, 1, {
    ...projects.recents[idx],
    pinned: !projects.recents[idx].pinned,
  });
  await persistRecents();
}

export async function removeRecent(path) {
  projects.recents = projects.recents.filter(r => r.path !== path);
  await persistRecents();
}


export function newProject(activeEditor) {
  loadingProject = true;
  try {
    const velocityDefaults = defaultVelocityState();
    velocityDefaults.steps = settings.editor?.velocitySteps ?? velocityDefaults.steps;
    velocityDefaults.algorithm = settings.editor?.velocityAlgorithm ?? velocityDefaults.algorithm;
    velocityDefaults.easing = settings.editor?.velocityEasing ?? velocityDefaults.easing;
    Object.assign(editor, deserializeVelocityState(velocityDefaults));
    resetKineticState();
    kinetic.transport.bpm = settings.editor?.kineticBpm ?? kinetic.transport.bpm;
    kinetic.transport.timeDiv = settings.editor?.kineticTimeDiv ?? kinetic.transport.timeDiv;
    kinetic.transport.totalDuration = settings.editor?.kineticDuration ?? kinetic.transport.totalDuration;

  projects.currentPath      = null;
  projects.activeEditor     = activeEditor;
  projects.currentName      = t('projects.untitled');
  projects.currentCreatedAt = null;
  implicitProject = false;
  projects.impressionsProjectId = projectIdOrNew(null);
  setImpressionsProject(projects.impressionsProjectId);
  projects.isDirty          = false;
  trackImpressionsEvent('project.create', { projectId: projects.impressionsProjectId });
  } finally {
    queueMicrotask(() => { loadingProject = false; });
  }
}


export async function openProject() {
  const path = await pickOpenPath(settings.paths?.lastProjectDir ?? null);
  if (!path) return false;
  return loadProjectFromPath(path);
}

export async function loadRecentProject(path) {
  return loadProjectFromPath(path);
}

export async function loadProjectFile(path) {
  return loadProjectFromPath(path);
}

async function loadProjectFromPath(path) {
  let data;
  try {
    data = await readProjectFile(path);
  } catch (err) {
    showToast(err.message, 'error', 5000);
    return false;
  }

  if (!isValidVelocityState(data.velocity)) {
    showToast(t('toasts.projects.missingVelocityData'), 'error', 5000);
    return false;
  }

  if (!isValidKineticState(data.kinetic)) {
    showToast(t('toasts.projects.missingKineticData'), 'error', 5000);
    return false;
  }

  loadingProject = true;
  try {
    Object.assign(
      editor,
      deserializeVelocityState(data.velocity)
    );

    applyKineticProjectState(
      deserializeKineticState(data.kinetic)
    );

    const loadedEditor = (data.activeEditor === 'kinetic' || data.activeEditor === 'velocity') ? data.activeEditor : 'velocity';

    projects.currentPath      = path;
    projects.activeEditor     = loadedEditor;
    projects.currentName      = data.name ?? basenameFromPath(path);
    projects.currentCreatedAt = data.createdAt ?? Date.now();
    implicitProject = false;
    projects.impressionsProjectId = projectIdOrNew(data.impressionsProjectId ?? data.wrappedProjectId);
    setImpressionsProject(projects.impressionsProjectId);
    projects.isDirty          = false;

    await Promise.resolve();
  } finally {
    loadingProject = false;
  }

  navigate(
    projects.activeEditor === 'kinetic'
      ? 'kinetic'
      : 'velocity'
  );
  trackImpressionsEvent('project.open', { projectId: projects.impressionsProjectId });
  showToast(t('toasts.projects.loaded', { name: projects.currentName }), 'success');

  try {
    await upsertRecent({
      path,
      name: projects.currentName,
      activeEditor: projects.activeEditor,
      thumbnail: data.thumbnail ?? null,
      touchModified: false,
    });
  } catch (err) {
    console.warn('Could not update recent projects:', err);
  }
  const dir = dirnameFromPath(path);
  if (dir) {
    try {
      await saveSetting('paths.lastProjectDir', dir);
    } catch (err) {
      console.warn('Could not update the project directory:', err);
    }
  }
  return true;
}


export async function saveProject() {
  if (!projects.currentPath) return saveProjectAs();
  return writeCurrentProjectTo(projects.currentPath);
}

export async function saveProjectAs() {
  const path = await pickSavePath(projects.currentName, settings.paths?.lastProjectDir ?? null);
  if (!path) return false;
  return writeCurrentProjectTo(path);
}

async function writeCurrentProjectTo(path) {
  const name = basenameFromPath(path);
  const thumbnail = await buildThumbnailForCurrentProject();

  // createdAt is stamped on first save and preserved on later saves, even save-as.
  if (projects.currentCreatedAt === null) {
    projects.currentCreatedAt = Date.now();
  }

  const revAtStart = editRevision;
  const projectId = projects.impressionsProjectId = projectIdOrNew(projects.impressionsProjectId);
  setImpressionsProject(projectId);

  const data = {
    aerolux: true,
    version: 1,
    impressionsProjectId: projectId,
    name,
    createdAt: projects.currentCreatedAt,
    modifiedAt: Date.now(),
    activeEditor: projects.activeEditor ?? 'velocity',
    thumbnail,
    velocity: serializeVelocityState(editor),
    kinetic: serializeKineticState(kinetic),
  };

  try {
    await writeProjectFile(path, data);
  } catch (err) {
    showToast(t('toasts.projects.saveFailed', { error: err.message }), 'error', 6000);
    return false;
  }

  if (implicitProject && projects.impressionsProjectId === projectId) {
    implicitProject = false;
    trackImpressionsEvent('project.create', { projectId });
  }
  trackImpressionsEvent('project.save', { projectId });
  projects.currentPath = path;
  projects.currentName = name;

  if (editRevision === revAtStart) {
    projects.isDirty = false;
    try {
      const { clearAutosave } = await import('../lib/aerolux/crash-recovery.svelte.js');
      await clearAutosave();
    } catch { /* autosave cleanup is best effort */ }

    if (editRevision !== revAtStart) {
      projects.isDirty = true;
      emitter.emit(projects.activeEditor === 'kinetic' ? 'kinetic:change' : 'gradient:change');
    }
  } else {
    projects.isDirty = true;
    emitter.emit(projects.activeEditor === 'kinetic' ? 'kinetic:change' : 'gradient:change');
  }

  await upsertRecent({
    path,
    name,
    activeEditor:      projects.activeEditor,
    thumbnail,
    touchModified: true,
  });

  const dir = dirnameFromPath(path);
  if (dir) await saveSetting('paths.lastProjectDir', dir);

  showToast(t('toasts.projects.saved', { name }), 'success');
  return true;
}

async function buildThumbnailForCurrentProject() {
  if (projects.activeEditor === 'velocity') {
    return buildVelocityThumbnail(editor);
  }
  if (projects.activeEditor === 'kinetic') {
    return buildKineticThumbnail(kinetic);
  }
  return null;
}

export function setActiveEditor(type) {
  if (type !== 'velocity' && type !== 'kinetic') {
    return;
  }
  projects.activeEditor = type;
}
