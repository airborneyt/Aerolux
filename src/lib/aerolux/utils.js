// src/lib/aerolux/utils.js
// these are small utility functions used throughout Aerolux

import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { t } from '../../stores/locale.svelte.js';

export function gradToText(result) {
  return result.map(g => `${g.step}, ${g.velocity};`).join('\n');
}

export function safeFilename(name) {
  return name.replace(/[^a-z0-9_\-]/gi, '_').replace(/__+/g, '_').toLowerCase();
}

export async function downloadText(text, filename) {
  const path = await save({
    defaultPath: filename,
    filters: [{ name: t('dialogs.textFilter'), extensions: ['txt'] }],
  });

  if (!path) return false;

  await writeTextFile(path, text);
  return true;
}