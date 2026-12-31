// src/lib/aerolux/impressions/activity.js
export const IDLE_MS = 120000;
export const INTERVAL_MS = 15000;

export function splitActivity(start, milliseconds) {
  const segments = [];
  let cursor = start;
  const end = start + milliseconds;
  while (cursor < end) {
    const d = new Date(cursor);
    const hour = d.getHours();
    const period = hour < 6 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    const day = [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
    const next = new Date(cursor);
    next.setHours(hour < 6 ? 6 : hour < 12 ? 12 : hour < 18 ? 18 : 24, 0, 0, 0);
    const stop = Math.min(end, next.getTime());
    if (stop <= cursor) break;
    segments.push({ day, period, seconds: (stop - cursor) / 1000 });
    cursor = stop;
  }
  return segments;
}

export class ActivityClock {
  constructor(account) {
    this.account = account;
    this.visible = false;
    this.focused = false;
    this.enabled = true;
    this.workspace = 'home';
    this.projectId = null;
    this.lastInteraction = null;
    this.point = null;
  }
  tick(mono, wall) {
    const prev = this.point;
    this.point = { mono, wall };
    if (!prev || !this.enabled || !this.visible || !this.focused || this.lastInteraction === null) return;
    const elapsed = mono - prev.mono;
    const wallElapsed = wall - prev.wall;
    if (elapsed <= 0 || elapsed > INTERVAL_MS * 2 || wallElapsed < 0 ||
        Math.abs(wallElapsed - elapsed) > 2000) return;
    const active = Math.max(0, Math.min(elapsed, this.lastInteraction + IDLE_MS - prev.mono));
    if (active) this.account(splitActivity(prev.wall, active), this.workspace, ['velocity','kinetic'].includes(this.workspace) ? this.projectId : null);
  }
  interact(mono, wall) {
    if (!this.enabled || !this.visible || !this.focused) return;
    if (this.lastInteraction === null || mono - this.lastInteraction >= IDLE_MS)
      this.tick(mono, wall);
    this.lastInteraction = mono;
  }
  state(mono, wall, changes) {
    this.tick(mono, wall);
    const wasReady = this.enabled && this.visible && this.focused;
    Object.assign(this, changes);
    if (!wasReady || !this.enabled || !this.visible || !this.focused) this.lastInteraction = null;
  }
}
