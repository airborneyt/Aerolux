// src/lib/aerolux/project-io.js
// backup-before-overwrite is handled here

import {
  readTextFile,
  writeTextFile,
  exists,
  remove,
  rename,
} from '@tauri-apps/plugin-fs';
import { open, save } from '@tauri-apps/plugin-dialog';
import { t } from '../../stores/locale.svelte.js';

const FILTERS = () => [{ name: t('dialogs.projectFilter'), extensions: ['alx'] }];


export async function pickOpenPath(defaultDir = null) {
  const result = await open({
    multiple: false,
    filters: FILTERS(),
    ...(defaultDir ? { defaultPath: defaultDir } : {}),
  });
  // plugin-dialog returns string | string[] | null depending on version/config
  if (Array.isArray(result)) return result[0] ?? null;
  return result;
}

function joinDirFile(dir, file) {
  if (!dir) return file;
  if (!file) return dir;
  const sep = dir.lastIndexOf('\\') > dir.lastIndexOf('/') ? '\\' : '/';
  const trimmedDir = dir.replace(/[\\/]+$/, '');
  if (!trimmedDir) return `${sep}${file}`;
  return `${trimmedDir}${sep}${file}`;
}

export async function pickSavePath(defaultName = null, defaultDir = null) {
  defaultName ??= t('dialogs.defaultProjectName');
  const suggestedPath = joinDirFile(defaultDir, `${defaultName}.alx`);
  const result = await save({
    defaultPath: suggestedPath,
    filters: FILTERS(),
  });
  return result ?? null;
}


// throws if the file is missing or not valid JSON
export async function readProjectFile(path) {
  const text = await readTextFile(path);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(t('dialogs.invalidProjectFile', { path }));
  }
  if (!parsed.aerolux) {
    throw new Error(t('dialogs.notProjectFile', { path }));
  }
  return parsed;
}

// existing file is backed up to "<path>.bak" first (best-effort)
export async function writeProjectFile(path, projectData) {
  const json = JSON.stringify(projectData, null, 2);
  const tmpPath = `${path}.tmp`;
  const bakPath = `${path}.bak`;

  try {
    await writeTextFile(tmpPath, json);
  } catch (err) {
    await removeIfExists(tmpPath);
    throw err;
  }

  let hadExisting = false;
  let backupContents = null;
  try {
    hadExisting = await pathExists(path);
    if (hadExisting) {
      try {
        backupContents = await readTextFile(path);
        await writeTextFile(bakPath, backupContents);
      } catch (backupErr) {
        // backups are best-effort. never block a save because of one
        console.warn('Project backup failed (continuing with save):', backupErr);
        backupContents = null;
      }
    }
    await rename(tmpPath, path);
  } catch (err) {
    await removeIfExists(tmpPath);
    if (hadExisting && backupContents !== null) {
      await restoreBackupIfNeeded(path, backupContents);
    }
    throw err;
  }
}

async function removeIfExists(path) {
  try {
    if (await exists(path)) await remove(path);
  } catch { /* best-effort temp cleanup */ }
}

async function restoreBackupIfNeeded(path, backupContents) {
  try {
    const current = await pathExists(path) ? await readTextFile(path) : null;
    if (current === backupContents) return;
    await writeTextFile(path, backupContents);
  } catch (err) {
    console.warn('Could not restore project backup:', err);
  }
}

export async function pathExists(path) {
  try {
    return await exists(path);
  } catch {
    return false;
  }
}

export async function removeBackup(path) {
  try {
    if (await exists(`${path}.bak`)) await remove(`${path}.bak`);
  } catch (err) {
    console.warn('Could not remove backup file:', err);
  }
}


export function basenameFromPath(path) {
  const parts = path.split(/[\\/]/);
  const file = parts[parts.length - 1] ?? path;
  return file.replace(/\.alx$/i, '');
}

export function dirnameFromPath(path) {
  const idx = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  if (idx === -1) return null;
  return path.slice(0, idx);
}