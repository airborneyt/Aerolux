// src/lib/aerolux/impressions/index.js
import { impressionsStore } from '../store.js';
import { ImpressionsCollector } from './collector.js';
import { ActivityClock, INTERVAL_MS } from './activity.js';
import { WORKSPACES, MODELS, classifyColour } from './schema.js';

const collector = new ImpressionsCollector({
  read: async () => {
    const current = await impressionsStore.get('data');
    return current
  },
  write: async data => { await impressionsStore.set('data', data); await impressionsStore.save(); }
});
const clock = new ActivityClock((...args) => {
  try { collector.activity(...args); } catch { /* collection is optional */ }
});
const point = () => [performance.now(), Date.now()];
let started = false;
let presenting = false;
let ended = false;
let interval;
const hardware = new Map();

export function trackImpressionsEvent(type, meta = {}) {
  try { return collector.track(type, meta); } catch { return false; }
}
export const getImpressionsStats = range => collector.stats(range);
export async function setImpressionsCollectionEnabled(enabled) {
  try {
    await collector.init();
    if (collector.data.enabled === !!enabled) return;
    if (!enabled && collector.data.enabled) {
      clock.state(...point(), { enabled: false });
      for (const session of hardware.values()) {
        accountHardware(session);
        session.at = null;
      }
    }
    await collector.enable(enabled);
    if (enabled) {
      for (const session of hardware.values()) session.at = performance.now();
      clock.state(...point(), { enabled: !presenting });
    }
  } catch { /* collection is optional */ }
}
export async function clearImpressionsData() {
  try {
    clock.state(...point(), {});
    for (const session of hardware.values())
      session.at = collector.data?.enabled ? performance.now() : null;
    await collector.clear();
  } catch { /* collection is optional */ }
}
export function setImpressionsWorkspace(workspace) {
  if (workspace === 'impressions') {
    presenting = true;
    clock.state(...point(), { enabled: false });
    return;
  }
  if (!WORKSPACES.includes(workspace)) return;
  const returning = presenting;
  presenting = false;
  clock.state(...point(), { workspace, enabled: collector.data?.enabled ?? true });
  if (!returning) trackImpressionsEvent('workspace.enter', { workspace });
}
export function trackColourSelection(colour) {
  const category = classifyColour(colour);
  if (category) trackImpressionsEvent('colour.select', category);
}
export function trackGradientExport(format, result, palette) {
  trackImpressionsEvent('gradient.export', { format });
  trackImpressionsEvent('gradient.commit');
  for (const step of result ?? []) {
    const category = classifyColour(palette?.[step.velocity]);
    if (category) trackImpressionsEvent('colour.output', category);
  }
}
export function setImpressionsProject(projectId) {
  clock.state(...point(), { projectId });
}
function accountHardware(session) {
  if (session.at === null || !collector.data?.enabled) return;
  const seconds = Math.max(0, (performance.now() - session.at) / 1000);
  let cursor = Date.now() - seconds * 1000;
  const end = Date.now();
  while (cursor < end) {
    const midnight = new Date(cursor);
    midnight.setHours(24, 0, 0, 0);
    const stop = Math.min(end, midnight.getTime());
    if (stop <= cursor) break;
    try { collector.track('hardware.duration', { model: session.model, seconds: (stop - cursor) / 1000 }, cursor); } catch { /* collection is optional */ }
    cursor = stop;
  }
}
export function impressionsDeviceConnected(key, model = 'unknown') {
  if (hardware.has(key)) return;
  const canonical = MODELS.includes(model) ? model : 'unknown';
  hardware.set(key, { model: canonical, at: collector.data?.enabled ? performance.now() : null });
  trackImpressionsEvent('hardware.connect', { model: canonical });
}
export function impressionsDeviceDisconnected(key) {
  const session = hardware.get(key);
  if (!session) return;
  hardware.delete(key);
  accountHardware(session);
  trackImpressionsEvent('hardware.disconnect', { model: session.model });
}

export async function initImpressions() {
  if (started) return;
  started = true;
  try {
    const enabled = await collector.init();
    if (enabled) for (const session of hardware.values()) session.at = performance.now();
    clock.state(...point(), { enabled: enabled && !presenting, visible: !document.hidden, focused: document.hasFocus() });
    trackImpressionsEvent('app.launch');
    trackImpressionsEvent('session.start');
    trackImpressionsEvent('workspace.enter', { workspace: clock.workspace });
    const interaction = () => clock.interact(...point());
    for (const event of ['keydown','pointerdown','pointermove','touchstart','wheel'])
      window.addEventListener(event, interaction, { passive: true });
    const transition = changes => {
      clock.state(...point(), changes);
      void collector.flush();
    };
    document.addEventListener('visibilitychange', () => transition({ visible: !document.hidden }));
    window.addEventListener('focus', () => transition({ focused: true }));
    window.addEventListener('blur', () => transition({ focused: false }));
    let ticks = 0;
    interval = setInterval(() => {
      clock.tick(...point());
      if (++ticks % 4 === 0 && collector.data?.enabled) {
        for (const session of hardware.values()) {
          accountHardware(session);
          session.at = performance.now();
        }
      }
      void collector.flush();
    }, INTERVAL_MS);
    const shutdown = async () => {
      if (ended) return;
      ended = true;
      clearInterval(interval);
      clock.state(...point(), { enabled: false });
      for (const key of hardware.keys()) impressionsDeviceDisconnected(key);
      trackImpressionsEvent('session.end');
      await collector.flush();
    };
    window.addEventListener('pagehide', () => { void shutdown(); });
    try {
      const { listen } = await import('@tauri-apps/api/event');
      await listen('launchpad:active-disconnected', () => impressionsDeviceDisconnected('launchpad'));
    } catch { /* browser preview or unavailable event API */ }
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const appWindow = getCurrentWindow();
      await appWindow.onCloseRequested(async event => {
        event.preventDefault();
        await shutdown();
        await appWindow.destroy();
      });
    } catch { /* browser preview or unavailable window API */ }
  } catch { /* collection shouldnt block startup */ }
}

import { monthSummary, latestCompleted, automaticMonth, markPresented } from './monthly.js';

export async function getImpressionsMonthSummary(year, month) {
  await collector.init();
  return structuredClone(monthSummary(collector.data, year, month));
}
export async function getLatestImpressionsMonth() {
  await collector.init();
  return structuredClone(latestCompleted(collector.data));
}
export async function getAutomaticImpressionsMonth() {
  await collector.init();
  return structuredClone(automaticMonth(collector.data));
}
export async function markImpressionsPresented(key) {
  await collector.init();
  if (markPresented(collector.data, key)) {
    collector.changed();
    await collector.flush();
  }
}
export async function exportImpressionsSnapshot() {
  await collector.init();
  clock.tick(...point());
  return collector.exportSnapshot();
}
