// src/lib/aerolux/impressions/monthly.js
import { localDay, summarize, emptyData, aggregateActivity, aggregateEvent } from './schema.js';

export function monthBounds(year, month) {
  if (!Number.isInteger(year) || year < 1970 || year > 9999 || !Number.isInteger(month) || month < 1 || month > 12)
    throw new RangeError('Invalid month');
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0);
  return { from: localDay(start), to: localDay(end), key: localDay(start).slice(0, 7) };
}
export function monthOf(date) {
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}
export function previousMonth(year, month) {
  monthBounds(year, month);
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}
const useful = d => d.activeSeconds > 0 || Object.keys(d.counts).some(k =>
  !['app.launch','session.start','session.end','workspace.enter'].includes(k) && d.counts[k] > 0);
const sorted = map => Object.entries(map).filter(([, n]) => n > 0).sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]));

export function monthSummary(data, year, month, now = new Date()) {
  const bounds = monthBounds(year, month);
  const currentKey = localDay(now).slice(0, 7);
  if (bounds.key > currentKey) throw new RangeError('Future month');
  const days = Object.entries(data.daily ?? {}).filter(([day, d]) => day >= bounds.from && day <= bounds.to && useful(d));
  const stats = summarize(data, bounds);
  const weekdays = {};
  let busiest = null;
  for (const [day, d] of days) {
    const weekday = new Date(day + 'T12:00:00').getDay();
    weekdays[weekday] = (weekdays[weekday] ?? 0) + d.activeSeconds;
    if (d.activeSeconds > 0 && (!busiest || d.activeSeconds > busiest.seconds ||
        (d.activeSeconds === busiest.seconds && day < busiest.day))) busiest = { day, seconds: d.activeSeconds };
  }
  const nodes = {}, modes = {}, colours = { hue: {}, saturation: {}, lightness: {}, samples: 0 };
  const output = Object.entries(stats.breakdowns).some(([key, n]) => key.startsWith('colour.output:') && n > 0);
  for (const [key, n] of Object.entries(stats.breakdowns)) {
    const [type, fields] = key.split(':');
    if (!fields || !n) continue;
    const meta = Object.fromEntries(fields.split(',').map(p => p.split('=')));
    if (type === 'node.add') nodes[meta.node] = (nodes[meta.node] ?? 0) + n;
    if (type === 'ambience.mode') modes[meta.mode] = (modes[meta.mode] ?? 0) + n;
    if (type === (output ? 'colour.output' : 'colour.select')) {
      colours.samples += n;
      for (const field of ['hue','saturation','lightness'])
        if (meta[field] !== undefined) colours[field][meta[field]] = (colours[field][meta[field]] ?? 0) + n;
    }
  }
  const features = Object.entries(data.features ?? {}).filter(([, f]) =>
    f.firstDay >= bounds.from && f.firstDay <= bounds.to).map(([id]) => id).sort();
  const prev = previousMonth(year, month);
  const prevBounds = prev.year >= 1970 ? monthBounds(prev.year, prev.month) : null;
  const prevStats = prevBounds ? summarize(data, prevBounds) : null;
  const workspaces = sorted(stats.workspaceSeconds);
  const previousWorkspaces = prevStats && prevStats.activeSeconds > 0 ? sorted(prevStats.workspaceSeconds) : [];
  return {
    year, month, key: bounds.key, ongoing: bounds.key === currentKey,
    collectionStarted: data.collectionStarted ?? null,
    partial: !!data.collectionStarted && data.collectionStarted > bounds.from,
    meaningful: days.length > 0, activeDays: days.length, activeSeconds: stats.activeSeconds,
    workspaces, previousWorkspace: previousWorkspaces[0]?.[0] ?? null,
    counts: stats.counts, distinctProjects: stats.distinctProjects,
    nodes: sorted(nodes), modes: sorted(modes), colours,
    busiest, weekday: sorted(weekdays)[0]?.[0] ?? null,
    period: sorted(stats.periodSeconds)[0]?.[0] ?? null, features
  };
}

export function storySections(summary) {
  const c = summary.counts;
  const sections = ['opening'];
  if (summary.workspaces.length) sections.push('workspace');
  if (summary.distinctProjects || summary.nodes.length || summary.modes.length ||
      Object.keys(c).some(k => k.startsWith('preset.') || k.startsWith('gradient.') || k.startsWith('colour.') || k === 'wire.add' || k === 'composite.create' || k === 'ambience.start' || k === 'node.remove'))
    sections.push('creative');
  if (summary.colours.samples) sections.push('colour');
  if (summary.busiest || summary.weekday !== null || summary.period) sections.push('rhythm');
  if (summary.features.length) sections.push('discoveries');
  sections.push('closing');
  return sections;
}

export function latestCompleted(data, now = new Date()) {
  const current = localDay(now).slice(0, 7);
  const keys = [...new Set(Object.keys(data.daily ?? {}).map(d => d.slice(0, 7)))]
    .filter(k => k < current).sort().reverse();
  for (const key of keys) {
    const [year, month] = key.split('-').map(Number);
    const summary = monthSummary(data, year, month, now);
    if (summary.meaningful) return summary;
  }
  return null;
}
export function markPresented(data, key) {
  if (typeof key !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(key) || data.presentedMonths.includes(key)) return false;
  data.presentedMonths.push(key);
  return true;
}
export function automaticMonth(data, now = new Date()) {
  const prev = previousMonth(now.getFullYear(), now.getMonth() + 1);
  const key = monthBounds(prev.year, prev.month).key;
  if (data.presentedMonths?.includes(key)) return null;
  const summary = monthSummary(data, prev.year, prev.month, now);
  return summary.meaningful ? summary : null;
}

export function demoData(year, month) {
  const bounds = monthBounds(year, month);
  const data = emptyData(true, new Date(year, month - 1, 1));
  const prev = previousMonth(year, month);
  data.collectionStarted = prev.year >= 1970 ? monthBounds(prev.year, prev.month).from : bounds.from;
  const id = '12345678-1234-4234-8234-123456789abc';
  const date = (day, y = year, m = month) => new Date(y, m - 1, day, 14);
  const add = (type, meta, d) => aggregateEvent(data, { type, meta }, d);
  if (prev.year >= 1970) aggregateActivity(data, [{ day: localDay(date(2, prev.year, prev.month)), period: 'morning', seconds: 2400 }], 'velocity', id);
  for (let i = 1; i <= 12; i++) {
    const d = date(i);
    const day = localDay(d);
    aggregateActivity(data, [{ day, period: 'afternoon', seconds: 900 + i * 180 }], i % 2 ? 'kinetic' : 'velocity', id);
    add(i === 1 ? 'project.create' : 'project.save', { projectId: id }, d);
    add('node.add', { node: ['sweep','ripple','noise'][i % 3] }, d);
    add('colour.output', { hue: [0,2,4,6,8,10][i % 6], saturation: 'high', lightness: 'mid' }, d);
    add('gradient.export', { format: 'text' }, d);
  }
  add('preset.save', {}, date(3));
  add('ambience.start', {}, date(5));
  add('ambience.mode', { mode: 'solar' }, date(5));
  return data;
}
export function demoSummary(year, month) {
  const data = demoData(year, month);
  const now = new Date(year, month - 1, 28);
  const summary = monthSummary(data, year, month, now);
  return { ...summary, ongoing: false, partial: false, demo: true };
}
