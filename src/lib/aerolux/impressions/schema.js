import { nodeTypes } from './node-types.js';
import { toHSL } from '../velocity/palette.js';

export const SCHEMA_VERSION = 1;
export const RETENTION_DAYS = 90;
export const MAX_RECENT_EVENTS = 5000;
export const WORKSPACES = ['home', 'velocity', 'kinetic', 'ambience', 'docs', 'settings'];
export const MODELS = ['pro_mk1', 'pro_mk3', 'launchpad_x', 'mini_mk3', 'mk2', 'unknown'];
export const AMBIENCE_MODES = ['aurora','generated','life','adaptive','ripples','starfield','breathing','rainfall','flowing','reaction-diffusion','solar','spiral','solid','song'];
const oneOf = values => value => values.includes(value);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export const isProjectId = uuid;
export function newProjectId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}
export function projectIdOrNew(id) { return uuid(id) ? id : newProjectId(); }

const definitions = {
  'app.launch': {}, 'session.start': {}, 'session.end': {},
  'workspace.enter': { workspace: oneOf(WORKSPACES) },
  'project.create': { projectId: uuid }, 'project.open': { projectId: uuid },
  'project.save': { projectId: uuid },
  'node.add': { node: v => nodeTypes.has(v) }, 'node.remove': { node: v => nodeTypes.has(v) },
  'wire.add': {}, 'composite.create': {},
  'colour.select': {
    hue: oneOf(['neutral', ...Array.from({ length: 12 }, (_, i) => i)]),
    saturation: oneOf(['low', 'mid', 'high']), lightness: oneOf(['dark', 'mid', 'light'])
  },
  'colour.output': {
    hue: oneOf(['neutral', ...Array.from({ length: 12 }, (_, i) => i)]),
    saturation: oneOf(['low', 'mid', 'high']), lightness: oneOf(['dark', 'mid', 'light'])
  },
  'gradient.commit': {}, 'gradient.export': { format: oneOf(['text', 'midi']) },
  'preset.save': {}, 'preset.load': {}, 'preset.delete': {}, 'preset.restore': {},
  'transfer.import': { format: oneOf(['midi', 'gradient', 'preset', 'scene']) },
  'transfer.export': { format: oneOf(['preset', 'scene']) },
  'hardware.connect': { model: oneOf(MODELS) }, 'hardware.disconnect': { model: oneOf(MODELS) },
  'hardware.duration': { model: oneOf(MODELS), seconds: v => Number.isFinite(v) && v > 0 && v <= 86400 },
  'ambience.start': {}, 'ambience.stop': {},
  'ambience.mode': { mode: oneOf(AMBIENCE_MODES) },
};

export function validateEvent(type, meta = {}) {
  if (!Object.hasOwn(definitions, type) || !meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  const fields = definitions[type];
  if (Object.keys(meta).length !== Object.keys(fields).length) return null;
  const clean = {};
  for (const [key, check] of Object.entries(fields)) {
    if (!Object.hasOwn(meta, key) || !check(meta[key])) return null;
    clean[key] = meta[key];
  }
  return { type, meta: clean };
}

export function classifyColour(colour) {
  if (!colour || ![colour.r, colour.g, colour.b].every(v => Number.isFinite(v) && v >= 0 && v <= 63)) return null;
  const { h, s, l } = toHSL(colour.r, colour.g, colour.b);
  return {
    hue: s < 0.08 || l < 0.04 || l > 0.96 ? 'neutral' : Math.floor(h * 12) % 12,
    saturation: s < 0.25 ? 'low' : s < 0.65 ? 'mid' : 'high',
    lightness: l < 0.33 ? 'dark' : l < 0.67 ? 'mid' : 'light'
  };
}

export function localDay(date) {
  const d = new Date(date);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
export function periodOf(date) {
  const h = new Date(date).getHours();
  return h < 6 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}
export function emptyData(enabled = true, now = Date.now()) {
  return { schemaVersion: SCHEMA_VERSION, enabled, collectionStarted: localDay(now),
    events: [], daily: {}, projects: {}, features: {}, presentedMonths: [] };
}
function dayRecord() {
  return { counts: {}, breakdowns: {}, activeSeconds: 0, workspaceSeconds: {}, periodSeconds: {}, projects: {} };
}
function inc(map, key, amount = 1) { map[key] = (map[key] ?? 0) + amount; }
export function ensureDay(data, day) { return data.daily[day] ??= dayRecord(); }
function featureFor(type) {
  if (type.startsWith('project.')) return 'projects';
  if (type.startsWith('node.') || type === 'wire.add' || type === 'composite.create') return 'kinetic';
  if (type.startsWith('colour.') || type.startsWith('gradient.')) return 'velocity';
  if (type.startsWith('preset.')) return 'presets';
  if (type.startsWith('hardware.')) return 'launchpad';
  if (type.startsWith('ambience.')) return 'ambience';
  return null;
}
function touchProject(data, id, day) {
  const p = data.projects[id] ??= { firstDay: day, lastDay: day, activeSeconds: 0, counts: {} };
  if (day < p.firstDay) p.firstDay = day;
  if (day > p.lastDay) p.lastDay = day;
  return p;
}
export function aggregateEvent(data, event, now) {
  const valid = validateEvent(event?.type, event?.meta);
  if (!data.enabled || !valid) return false;
  const { type, meta } = valid;
  const day = localDay(now);
  const d = ensureDay(data, day);
  if (type !== 'hardware.duration' && type !== 'colour.output') inc(d.counts, type);
  // UUIDs have their own aggregates; durations are accounted for separately.
  const dimension = Object.entries(meta).filter(([k]) => k !== 'projectId' && k !== 'seconds')
    .map(([k, v]) => k + '=' + v).join(',');
  if (dimension) inc(d.breakdowns, type + ':' + dimension, type === 'hardware.duration' ? meta.seconds : 1);
  if (meta.projectId) {
    const p = touchProject(data, meta.projectId, day);
    inc(p.counts, type);
    const dp = d.projects[meta.projectId] ??= { counts: {}, activeSeconds: 0 };
    inc(dp.counts, type);
  }
  const feature = type === 'colour.output' ? null : type === 'workspace.enter' && ['velocity','kinetic','ambience'].includes(meta.workspace)
    ? meta.workspace : featureFor(type);
  if (feature && type !== 'hardware.duration' && type !== 'hardware.disconnect') {
    const f = data.features[feature] ??= { firstDay: day, lastDay: day, uses: 0, returns: 0 };
    const gap = (Date.parse(day) - Date.parse(f.lastDay)) / 86400000;
    if (gap >= 30) f.returns++;
    f.lastDay = day;
    f.uses++;
  }
  if (type === 'hardware.duration' || type === 'colour.output') return true;
  data.events.push({ day, period: periodOf(now), type, meta });
  return true;
}

export function aggregateActivity(data, segments, workspace, projectId) {
  if (!data.enabled || !WORKSPACES.includes(workspace)) return;
  for (const { day, period, seconds } of segments) {
    if (!validDay(day) || !['night','morning','afternoon','evening'].includes(period) ||
        !Number.isFinite(seconds) || seconds <= 0 || seconds > 86400) continue;
    const d = ensureDay(data, day);
    d.activeSeconds += seconds;
    inc(d.workspaceSeconds, workspace, seconds);
    inc(d.periodSeconds, period, seconds);
    if (uuid(projectId)) {
      touchProject(data, projectId, day).activeSeconds += seconds;
      const dp = d.projects[projectId] ??= { counts: {}, activeSeconds: 0 };
      dp.activeSeconds += seconds;
    }
  }
}

export function pruneEvents(data, now, retention = RETENTION_DAYS) {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - retention + 1);
  const day = localDay(cutoff);
  data.events = data.events.filter(e => e.day >= day).slice(-MAX_RECENT_EVENTS);
}
function validDay(day) {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}
const record = v => v && typeof v === 'object' && !Array.isArray(v);
const number = v => Number.isFinite(v) && v >= 0 ? v : 0;
function numericMap(value, accept) {
  return Object.fromEntries(Object.entries(record(value) ? value : {})
    .filter(([k, v]) => accept(k) && Number.isFinite(v) && v >= 0));
}
const eventName = k => Object.hasOwn(definitions, k);
function breakdownKey(k) {
  const colon = k.indexOf(':');
  if (colon < 0) return false;
  const type = k.slice(0, colon);
  if (!eventName(type)) return false;
  const meta = {};
  for (const part of k.slice(colon + 1).split(',')) {
    const [key, value] = part.split('=');
    if (!key || value === undefined || part !== key + '=' + value) return false;
    meta[key] = key === 'hue' && /^\d+$/.test(value) ? Number(value) : value;
  }
  if (type === 'hardware.duration') meta.seconds = 1;
  return !!validateEvent(type, meta);
}
export function migrateData(raw, now = Date.now()) {
  // Version 0 was an unversioned/empty store. Unknown versions cannot be interpreted.
  if (!record(raw) || (raw.schemaVersion !== 1 && raw.schemaVersion !== 0 && raw.schemaVersion !== undefined))
    return emptyData(typeof raw?.enabled === 'boolean' ? raw.enabled : true, now);
  const data = emptyData(typeof raw.enabled === 'boolean' ? raw.enabled : true, now);
  if (validDay(raw.collectionStarted)) data.collectionStarted = raw.collectionStarted;
  if (Array.isArray(raw.presentedMonths))
    data.presentedMonths = [...new Set(raw.presentedMonths.filter(k => typeof k === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(k)))];
  if (Array.isArray(raw.events)) {
    for (const e of raw.events) {
      const v = validateEvent(e?.type, e?.meta);
      if (v && validDay(e.day) && ['night','morning','afternoon','evening'].includes(e.period))
        data.events.push({ day: e.day, period: e.period, ...v });
    }
  }
  for (const [day, d] of Object.entries(record(raw.daily) ? raw.daily : {})) {
    if (!validDay(day) || !record(d)) continue;
    const out = dayRecord();
    out.counts = numericMap(d.counts, eventName);
    out.breakdowns = numericMap(d.breakdowns, breakdownKey);
    out.activeSeconds = number(d.activeSeconds);
    out.workspaceSeconds = numericMap(d.workspaceSeconds, oneOf(WORKSPACES));
    out.periodSeconds = numericMap(d.periodSeconds, oneOf(['night','morning','afternoon','evening']));
    for (const [id, p] of Object.entries(record(d.projects) ? d.projects : {})) {
      if (uuid(id) && record(p)) out.projects[id] = { counts: numericMap(p.counts, eventName), activeSeconds: number(p.activeSeconds) };
    }
    data.daily[day] = out;
  }
  for (const [id, p] of Object.entries(record(raw.projects) ? raw.projects : {})) {
    if (uuid(id) && record(p) && validDay(p.firstDay) && validDay(p.lastDay))
      data.projects[id] = { firstDay: p.firstDay, lastDay: p.lastDay, activeSeconds: number(p.activeSeconds), counts: numericMap(p.counts, eventName) };
  }
  for (const [key, f] of Object.entries(record(raw.features) ? raw.features : {})) {
    if (['projects','kinetic','velocity','presets','launchpad','ambience'].includes(key) && record(f) && validDay(f.firstDay) && validDay(f.lastDay))
      data.features[key] = { firstDay: f.firstDay, lastDay: f.lastDay, uses: number(f.uses), returns: number(f.returns) };
  }
  pruneEvents(data, now);
  return data;
}

export function summarize(data, { from, to } = {}) {
  const result = { counts: {}, breakdowns: {}, activeSeconds: 0, workspaceSeconds: {}, periodSeconds: {},
    projects: {}, activeDays: 0, weekdays: {} };
  for (const [day, d] of Object.entries(data.daily)) {
    if ((from && day < from) || (to && day > to)) continue;
    result.activeDays++;
    inc(result.weekdays, new Date(day + 'T12:00:00').getDay());
    result.activeSeconds += d.activeSeconds;
    for (const field of ['counts','breakdowns','workspaceSeconds','periodSeconds'])
      for (const [key, value] of Object.entries(d[field])) inc(result[field], key, value);
    for (const [id, p] of Object.entries(d.projects)) {
      const dp = result.projects[id] ??= { firstDay: day, lastDay: day, activeSeconds: 0, counts: {} };
      if (day < dp.firstDay) dp.firstDay = day;
      if (day > dp.lastDay) dp.lastDay = day;
      dp.activeSeconds += p.activeSeconds;
      for (const [key, value] of Object.entries(p.counts)) inc(dp.counts, key, value);
    }
  }
  result.distinctProjects = Object.keys(result.projects).length;
  return result;
}
