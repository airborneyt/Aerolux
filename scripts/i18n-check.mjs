#!/usr/bin/env node
// validates i18n catalogs: key parity vs en.json, no empty values,
// identical {placeholder} sets per key
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/lib/aerolux/i18n/locales');
const files = readdirSync(dir).filter(f => f.endsWith('.json')).sort();
const catalogs = {};
for (const f of files) {
  try { catalogs[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dir, f), 'utf8')); }
  catch (e) { console.error(`✗ ${f}: invalid JSON — ${e.message}`); process.exit(1); }
}
if (!catalogs.en) { console.error('✗ en.json missing'); process.exit(1); }

const placeholders = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
let errors = 0;
const enKeys = Object.keys(catalogs.en).sort();
for (const [code, cat] of Object.entries(catalogs)) {
  if (code === 'en') continue;
  const keys = Object.keys(cat);
  for (const k of enKeys) if (!(k in cat)) { console.error(`✗ ${code}: missing "${k}"`); errors++; }
  for (const k of keys) if (!(k in catalogs.en)) {
    // plural-category variants (e.g. ru _few/_many) are allowed extras when
    // the base key exists in en with _one/_other variants
    const m = k.match(/^(.+)_(zero|one|two|few|many|other)$/);
    const baseOk = m && (`${m[1]}_other` in catalogs.en || `${m[1]}_one` in catalogs.en);
    if (!baseOk) { console.error(`✗ ${code}: extra key "${k}" (not in en)`); errors++; }
  }
}
for (const [code, cat] of Object.entries(catalogs)) {
  for (const [k, v] of Object.entries(cat)) {
    if (typeof v !== 'string' || !v.trim()) { console.error(`✗ ${code}: "${k}" is empty/non-string`); errors++; continue; }
    const enVal = catalogs.en[k] ?? catalogs.en[k.replace(/_(zero|one|two|few|many|other)$/, '_other')] ?? '';
    if (code !== 'en' && placeholders(v) !== placeholders(enVal)) {
      console.error(`✗ ${code}: "${k}" placeholders [${placeholders(v)}] != en [${placeholders(enVal)}] — en: ${enVal}`); errors++;
    }
  }
}
if (errors) { console.error(`\ni18n check FAILED: ${errors} problem(s) across ${Object.keys(catalogs).length} catalogs (${enKeys.length} en keys)`); process.exit(1); }
console.log(`✓ i18n check passed: ${Object.keys(catalogs).length} catalogs, ${enKeys.length} keys, parity + placeholders OK`);
