import { settings, saveSetting } from './settings.svelte.js';
// English is bundled (synchronous fallback); other catalogs load lazily per locale.
import en from '../lib/aerolux/i18n/locales/en.json' with { type: 'json' };

const catalogLoaders = {
  es: () => import('../lib/aerolux/i18n/locales/es.json'),
  de: () => import('../lib/aerolux/i18n/locales/de.json'),
  'zh-Hans': () => import('../lib/aerolux/i18n/locales/zh-Hans.json'),
  hi: () => import('../lib/aerolux/i18n/locales/hi.json'),
  fr: () => import('../lib/aerolux/i18n/locales/fr.json'),
  ja: () => import('../lib/aerolux/i18n/locales/ja.json'),
  ko: () => import('../lib/aerolux/i18n/locales/ko.json'),
  ta: () => import('../lib/aerolux/i18n/locales/ta.json'),
  tr: () => import('../lib/aerolux/i18n/locales/tr.json'),
  id: () => import('../lib/aerolux/i18n/locales/id.json'),
  ms: () => import('../lib/aerolux/i18n/locales/ms.json'),
  ru: () => import('../lib/aerolux/i18n/locales/ru.json'),
  'pt-BR': () => import('../lib/aerolux/i18n/locales/pt-BR.json'),
  it: () => import('../lib/aerolux/i18n/locales/it.json'),
  uk: () => import('../lib/aerolux/i18n/locales/uk.json'),
  vi: () => import('../lib/aerolux/i18n/locales/vi.json'),
  ar: () => import('../lib/aerolux/i18n/locales/ar.json'),
  th: () => import('../lib/aerolux/i18n/locales/th.json'),
  fil: () => import('../lib/aerolux/i18n/locales/fil.json'),
  'zh-Hant': () => import('../lib/aerolux/i18n/locales/zh-Hant.json'),
};

export const SUPPORTED_LOCALES = ['en', 'es', 'de', 'zh-Hans', 'zh-Hant', 'hi', 'fr', 'ja', 'ko', 'ta', 'tr', 'id', 'ms', 'ru', 'pt-BR', 'it', 'uk', 'vi', 'ar', 'th', 'fil'];
export const FALLBACK_LOCALE = 'en';

const RTL_PRIMARY = new Set(['ar', 'fa', 'he', 'ur', 'ps', 'sd', 'yi']);

const catalogs = { en };

const pendingCatalogs = new Map();

export const locale = $state({
  preference: 'system',
  resolved: FALLBACK_LOCALE,
  detected: FALLBACK_LOCALE,
  loadVersion: 0,
});

// No-op for en/bundled or unknown codes; unavailable falls back to English.
export function ensureCatalog(code) {
  if (!code || code === FALLBACK_LOCALE || catalogs[code]) {
    return Promise.resolve(catalogs[code] ?? null);
  }
  if (pendingCatalogs.has(code)) return pendingCatalogs.get(code);
  const loader = catalogLoaders[code];
  if (!loader) return Promise.resolve(null);
  const promise = loader()
    .then(mod => {
      catalogs[code] = mod.default ?? mod;
      pendingCatalogs.delete(code);
      locale.loadVersion += 1;
      return catalogs[code];
    })
    .catch(err => {
      pendingCatalogs.delete(code);
      console.warn(`[i18n] failed to load catalog "${code}":`, err);
      return null;
    });
  pendingCatalogs.set(code, promise);
  return promise;
}

export function isCatalogLoaded(code) {
  return Boolean(catalogs[code]);
}

const listeners = new Set();
export function onLocaleChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function primarySubtag(tag) {
  return String(tag || '').toLowerCase().split('-')[0];
}

// Map one BCP-47 tag to a supported locale, or null. Chinese resolves by
// script: Hant/HK/TW/MO → zh-Hant, everything else → zh-Hans. Filipino has
// two primaries in the wild (fil = modern, tl = legacy/Windows) → fil.
export function matchSupportedLocale(tag) {
  if (!tag) return null;
  const lower = String(tag).toLowerCase();
  for (const code of SUPPORTED_LOCALES) {
    if (lower === code.toLowerCase()) return code;
  }
  const primary = primarySubtag(lower);
  if (primary === 'zh') {
    if (/(^|-)hant(-|$)/.test(lower) || /(^|-)(tw|hk|mo)(-|$)/.test(lower)) return 'zh-Hant';
    return 'zh-Hans';
  }
  if (primary === 'tl') return 'fil';
  for (const code of SUPPORTED_LOCALES) {
    if (primarySubtag(code) === primary) return code;
  }
  return null;
}

export function detectSystemLocale() {
  const langs = typeof navigator !== 'undefined'
    ? (navigator.languages?.length ? navigator.languages : [navigator.language])
    : [];
  for (const lang of langs) {
    const hit = matchSupportedLocale(lang);
    if (hit) return hit;
  }
  return FALLBACK_LOCALE;
}

function resolveFrom(preference, detected) {
  if (preference && preference !== 'system') {
    const hit = matchSupportedLocale(preference);
    if (hit) return hit;
  }
  return detected || FALLBACK_LOCALE;
}

function applyDocumentLocale() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale.resolved;
  document.documentElement.dir = RTL_PRIMARY.has(primarySubtag(locale.resolved)) ? 'rtl' : 'ltr';
  const boot = document.getElementById('al-boot');
  if (boot) boot.setAttribute('aria-label', t('boot.loading'));
}

function setResolved(next) {
  const changed = next !== locale.resolved;
  locale.resolved = next;
  applyDocumentLocale();
  if (changed) for (const fn of [...listeners]) { try { fn(next); } catch {} }
}

// Call once after loadSettings(), before mount().
export async function initLocale() {
  locale.preference = settings.locale?.preference || 'system';
  locale.detected = detectSystemLocale();
  locale.resolved = resolveFrom(locale.preference, locale.detected);
  applyDocumentLocale();
  await ensureCatalog(locale.resolved);
  applyDocumentLocale();
  return locale.resolved;
}

let switchSeq = 0;

export async function setLocalePreference(preference) {
  const seq = ++switchSeq;
  const next = !preference || preference === 'system'
    ? 'system'
    : (matchSupportedLocale(preference) || preference);
  locale.preference = next;
  if (next === 'system') locale.detected = detectSystemLocale();
  const target = resolveFrom(next, locale.detected);
  await ensureCatalog(target);
  if (seq !== switchSeq) return;
  setResolved(target);
  await saveSetting('locale.preference', next);
}

export function getResolvedLocale() {
  return locale.resolved;
}

export function localeEndonym(code) {
  try {
    return new Intl.DisplayNames([code], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
}

const endonymCollator = new Intl.Collator('en');
export const SORTED_LOCALES = [...SUPPORTED_LOCALES].sort((a, b) =>
  endonymCollator.compare(localeEndonym(a), localeEndonym(b)));

function lookup(code, key) {
  return catalogs[code]?.[key];
}

function interpolate(template, params) {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : m);
}

export function t(key, params) {
  // Reading loadVersion subscribes effects/templates to lazy catalog arrivals.
  void locale.loadVersion;
  const resolved = locale.resolved || FALLBACK_LOCALE;
  let template;
  if (params && typeof params.count === 'number') {
    let category = 'other';
    try { category = new Intl.PluralRules(resolved).select(params.count); } catch {}
    template = lookup(resolved, `${key}_${category}`)
      ?? lookup(resolved, `${key}_other`)
      ?? lookup(resolved, key)
      ?? lookup(FALLBACK_LOCALE, `${key}_${category}`)
      ?? lookup(FALLBACK_LOCALE, `${key}_other`)
      ?? lookup(FALLBACK_LOCALE, key);
  } else {
    template = lookup(resolved, key) ?? lookup(FALLBACK_LOCALE, key);
  }
  if (template === undefined) {
    if (import.meta.env?.DEV) console.warn(`[i18n] missing key: ${key} (${resolved})`);
    return key;
  }
  return interpolate(template, params);
}

export function formatDate(value, options) {
  return new Intl.DateTimeFormat(locale.resolved, options).format(value);
}
export function formatTime(value, options) {
  return new Intl.DateTimeFormat(locale.resolved, options ?? { hour: '2-digit', minute: '2-digit' }).format(value);
}
export function formatDateTime(value, options) {
  return new Intl.DateTimeFormat(locale.resolved, options ?? { dateStyle: 'medium', timeStyle: 'short' }).format(value);
}
export function formatNumber(value, options) {
  return new Intl.NumberFormat(locale.resolved, options).format(value);
}
export function formatPercent(value, options) {
  return new Intl.NumberFormat(locale.resolved, { style: 'percent', ...options }).format(value);
}
export function formatRelativeTime(value, unit, options) {
  return new Intl.RelativeTimeFormat(locale.resolved, { numeric: 'auto', ...options }).format(value, unit);
}
export function formatList(items, options) {
  return new Intl.ListFormat(locale.resolved, options).format(items);
}
