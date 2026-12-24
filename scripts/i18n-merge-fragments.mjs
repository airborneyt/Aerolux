#!/usr/bin/env node
// merges src/lib/aerolux/i18n/fragments/*.json ({lang: {key: value}}) into
// src/lib/aerolux/i18n/locales/<lang>.json
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fragDir = join(root, 'src/lib/aerolux/i18n/fragments');
const locDir = join(root, 'src/lib/aerolux/i18n/locales');
if (!existsSync(fragDir)) { console.log('no fragments dir — nothing to merge'); process.exit(0); }
const files = readdirSync(fragDir).filter(f => f.endsWith('.json')).sort();
const catalogs = {};
for (const f of readdirSync(locDir).filter(f => f.endsWith('.json'))) {
  catalogs[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(locDir, f), 'utf8'));
}
let conflicts = 0, added = 0;
for (const f of files) {
  const frag = JSON.parse(readFileSync(join(fragDir, f), 'utf8'));
  for (const [lang, entries] of Object.entries(frag)) {
    if (!catalogs[lang]) { console.error(`✗ ${f}: unknown language "${lang}"`); conflicts++; continue; }
    for (const [k, v] of Object.entries(entries)) {
      if (k in catalogs[lang] && catalogs[lang][k] !== v) {
        console.error(`✗ conflict "${k}" (${lang}) in ${f}: "${catalogs[lang][k]}" vs "${v}"`); conflicts++;
      } else if (!(k in catalogs[lang])) {
        catalogs[lang][k] = v; added++;
      }
    }
  }
}
if (conflicts) { console.error(`\nmerge FAILED: ${conflicts} conflict(s)`); process.exit(1); }
for (const [lang, cat] of Object.entries(catalogs)) {
  const sorted = Object.fromEntries(Object.entries(cat).sort(([a], [b]) => a < b ? -1 : 1));
  writeFileSync(join(locDir, `${lang}.json`), JSON.stringify(sorted, null, 2) + '\n');
}
console.log(`✓ merged ${files.length} fragment(s): ${added} new keys; totals: ${Object.entries(catalogs).map(([l, c]) => `${l}=${Object.keys(c).length}`).join(', ')}`);
