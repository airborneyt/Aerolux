// src/stores/kineticKeyboard.svelte.js
// one focus owner and one dispatch point for kinetic editor shortcuts
let activeSurface = 'graph';
let active = false;
let pageActions = {};
let graphActions = {};
let splineActions = {};
let detach = null;

const isTextEntry = target => {
    if (!(target instanceof Element)) return false;
    return target.isContentEditable || !!target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]');
};

function onKeyDown(e) {
    if (!active || e.defaultPrevented || e.isComposing || e.altKey || isTextEntry(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const action = (name, ...args) => {
        const fn = pageActions[name] ?? (activeSurface === 'graph' ? graphActions[name] : splineActions[name]);
        if (!fn) return false;
        e.preventDefault();
        fn(...args);
        return true;
    };

    if (e.code === 'Space' && !mod && !e.shiftKey) { action('togglePlayback'); return; }
    if (mod && e.code === 'Backslash' && !e.shiftKey) { action('toggleNodeMenu'); return; }
    if (mod && key === 'z') { action(e.shiftKey ? 'redo' : 'undo'); return; }
    if (mod && key === 'y') { action('redo'); return; }
    if (mod && key === 'a') { action('selectAll'); return; }
    if (mod && key === 'c') { action('copy'); return; }
    if (mod && key === 'x') { action('cut'); return; }
    if (mod && key === 'v') { action('paste'); return; }
    if (mod && key === 'd') { action('duplicate'); return; }
    if (activeSurface === 'graph') {
        if (mod && key === 'g') { action('group'); return; }
        if ((e.key === 'Home' || e.key === '.') && !mod && !e.shiftKey) { action('resetView'); return; }
        if (e.shiftKey && !mod && !e.altKey && e.code === 'Digit1') { action('frameAll'); return; }
        if (e.shiftKey && !mod && !e.altKey && e.code === 'Digit2') { action('frameSelected'); return; }
        if (e.key === '0' && !mod && !e.shiftKey && !e.altKey) { action('toggleNode'); return; }
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
        const hasDelete = (activeSurface === 'graph' ? graphActions : splineActions).delete;
        if (hasDelete) action('delete');
        return;
    }
    if (e.key === 'Escape') { action('escape'); return; }
    if (e.key.startsWith('Arrow')) {
        const fn = activeSurface === 'graph' ? graphActions.arrow : splineActions.arrow;
        if (fn?.(e.key, e.shiftKey)) e.preventDefault();
    }
}

export function registerKineticKeyboardActions(surface, actions) {
    const registry = surface === 'page' ? pageActions : surface === 'graph' ? graphActions : splineActions;
    Object.assign(registry, actions);
    if (surface === 'page' && !detach) {
        active = true;
        window.addEventListener('keydown', onKeyDown);
        detach = () => { active = false; window.removeEventListener('keydown', onKeyDown); detach = null; };
    }
    return () => {
        for (const key of Object.keys(actions)) if (registry[key] === actions[key]) delete registry[key];
        if (!Object.keys(pageActions).length && !Object.keys(graphActions).length && !Object.keys(splineActions).length) detach?.();
    };
}

export function focusKineticSurface(surface) {
    activeSurface = surface;
}
