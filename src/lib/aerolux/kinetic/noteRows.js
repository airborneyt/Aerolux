// src/lib/aerolux/kinetic/noteRows.js
import { getDeviceGrid, localToCanvas } from './sampleDevice.js';

const near = v => Math.abs(v - Math.round(v)) < 1e-6;

// canvas cells a device can address, as [{x,y}]
export function deviceCells(device) {
    const out = [];
    for (const c of getDeviceGrid()) {
        if (c.sysexPad == null || c.zone === 'corner') continue;
        if (!near(c.x) || !near(c.y)) continue;
        const p = localToCanvas(c, device);
        out.push({ x: Math.round(p.x), y: Math.round(p.y) });
    }
    return out;
}

/**
    unique canvas rows for all enabled devices, plus orphan rows for notes no enabled device addresses.
    with `filterDeviceId`, only that device's rows (and orphans) are returned
    @returns {Array<{key:string,x:number,y:number,deviceIds:string[],orphan:boolean,group:string}>}
*/
export function buildRows(devices, notes = [], filterDeviceId = null) {
    const rows = new Map();
    for (const d of devices) {
        if (!d.enabled) continue;
        for (const { x, y } of deviceCells(d)) {
            const key = `${x},${y}`;
            const row = rows.get(key) ?? { key, x, y, deviceIds: [], orphan: false, group: '' };
            row.deviceIds.push(d.id);
            rows.set(key, row);
        }
    }
    const cmp = (a, b) => a.y - b.y || a.x - b.x;
    let addressable = [...rows.values()].sort(cmp);
    if (filterDeviceId) addressable = addressable.filter(r => r.deviceIds.includes(filterDeviceId));
    for (const r of addressable) r.group = filterDeviceId ?? r.deviceIds[0];
    const orphans = new Map();
    for (const n of notes) {
        const key = `${n.x},${n.y}`;
        if (!rows.has(key) && !orphans.has(key)) orphans.set(key, { key, x: n.x, y: n.y, deviceIds: [], orphan: true, group: 'orphan' });
    }
    return [...addressable, ...[...orphans.values()].sort(cmp)];
}

/**
    flat row list, or (with 2+ device groups) collapsible per-device sections
    a shared cell stays one row, listed under its first device
    @returns {Array<{type:'row',id:string,row:object}|{type:'header',id:string,groupId:string,label:string,count:number,collapsed:boolean}>}
*/
export function buildLayout(rows, devices, collapsed = new Set()) {
    const flat = () => rows.map(row => ({ type: 'row', id: row.key, row }));
    const groups = [...new Set(rows.filter(r => !r.orphan).map(r => r.group))];
    if (groups.length < 2) return flat();
    const sections = devices.filter(d => groups.includes(d.id)).map(d => ({ id: d.id, label: d.instanceNo }));
    if (rows.some(r => r.orphan)) sections.push({ id: 'orphan', label: 'Unaddressable' });
    const out = [];
    for (const sec of sections) {
        const mine = rows.filter(r => r.group === sec.id);
        const isCollapsed = collapsed.has(sec.id);
        out.push({ type: 'header', id: `h:${sec.id}`, groupId: sec.id, label: sec.label, count: mine.length, collapsed: isCollapsed });
        if (!isCollapsed) for (const row of mine) out.push({ type: 'row', id: row.key, row });
    }
    return out;
}