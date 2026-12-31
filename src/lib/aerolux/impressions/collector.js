// src/lib/aerolux/impressions/collector.js
// schlawg didnt pay the bill collector
import { aggregateActivity, aggregateEvent, emptyData, migrateData, pruneEvents, summarize, validateEvent } from './schema.js';

export class ImpressionsCollector {
  constructor(storage, { now = Date.now, schedule = setTimeout, cancel = clearTimeout } = {}) {
    this.storage = storage;
    this.now = now;
    this.schedule = schedule;
    this.cancel = cancel;
    this.data = null;
    this.ready = null;
    this.writes = Promise.resolve();
    this.timer = null;
    this.dirty = false;
  }
  init() {
    return this.ready ??= (async () => {
      try { this.data = migrateData(await this.storage.read(), this.now()); }
      catch { this.data = emptyData(true, this.now()); }
      this.changed();
      return this.data.enabled;
    })();
  }
  changed() {
    this.dirty = true;
    if (this.timer === null) this.timer = this.schedule(() => {
      this.timer = null;
      void this.flush();
    }, 15000);
  }
  track(type, meta = {}, at = this.now()) {
    if (!this.data || !validateEvent(type, meta)) return false;
    if (!aggregateEvent(this.data, { type, meta }, at)) return false;
    pruneEvents(this.data, this.now());
    this.changed();
    return true;
  }
  activity(segments, workspace, projectId) {
    if (!this.data?.enabled || !segments.length) return;
    aggregateActivity(this.data, segments, workspace, projectId);
    this.changed();
  }
  flush() {
    if (this.timer !== null) { this.cancel(this.timer); this.timer = null; }
    if (!this.data || !this.dirty) return this.writes;
    pruneEvents(this.data, this.now());
    const snapshot = structuredClone(this.data);
    this.dirty = false;
    this.writes = this.writes.then(async () => {
      try { await this.storage.write(snapshot); return true; }
      catch { this.dirty = true; return false; }
    });
    return this.writes;
  }
  async enable(enabled) {
    await this.init();
    this.data.enabled = !!enabled;
    this.changed();
    return this.flush();
  }
  async clear() {
    await this.init();
    this.data = emptyData(this.data.enabled, this.now());
    this.changed();
    return this.flush();
  }
  async exportSnapshot() {
    await this.init();
    const eventCount = this.data.events.length;
    pruneEvents(this.data, this.now());
    if (eventCount !== this.data.events.length) this.changed();
    for (;;) {
      const pending = this.flush();
      const ok = await pending;
      if (ok === false) throw new Error('Impressions storage could not be flushed');
      if (!this.dirty && pending === this.writes) break;
    }
    const data = structuredClone(this.data);
    const exportedAt = new Date(this.now()).toISOString();
    return { exportVersion: 1, schemaVersion: data.schemaVersion, exportedAt, data, allTime: summarize(data) };
  }
  async stats(range) {
    await this.init();
    return structuredClone({ schemaVersion: this.data.schemaVersion, enabled: this.data.enabled,
      collectionStarted: this.data.collectionStarted, features: this.data.features,
      ...summarize(this.data, range) });
  }
}
