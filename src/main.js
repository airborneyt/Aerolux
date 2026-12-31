import { initImpressions } from './lib/aerolux/impressions/index.js';
import { mount, tick } from 'svelte';
import { invoke } from '@tauri-apps/api/core';
import App from './App.svelte';
import './app.css';
import './lib/aerolux/aerolux-init.svelte.js'
import { loadSettings, settings } from './stores/settings.svelte.js';
import { initHaptics } from './lib/aerolux/haptics.js';
import { initTouchBar } from './lib/aerolux/touchbar.svelte';
import { audio } from './lib/aerolux/audio/index.js';
import './lib/aerolux/audio/sfx/catalog.js';
import './lib/aerolux/audio/ost/catalog.js'
import { applyTheme } from './stores/theme.svelte.js';
import { applyMotion } from './stores/motion.svelte.js';
import { initLocale } from './stores/locale.svelte.js';
import { loadRecents } from './stores/projects.svelte.js';
import { initMenuBridge } from './lib/aerolux/menu-bridge.svelte.js';
import { initWindowTitle } from './lib/aerolux/window-title.svelte.js';
import { markSessionStart, initCrashRecovery, startAutosaveWatcher } from './lib/aerolux/crash-recovery.svelte.js';
import { checkForUpdate } from './stores/updater.svelte.js';
import { initialiseDiscordActivity, setDiscordContext } from './lib/aerolux/discord.js';
import { pushLaunchpadOverrides } from './lib/aerolux/launchpad.js';


const bootEl     = document.getElementById('al-boot');
const bootStart  = window.__AL_BOOT_START ?? performance.now();
const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function finishBoot() {
    await tick();
    await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
    );

    const calm = reducedMotion || settings.motion.tier === 'motion-none';
    document.body.classList.toggle('al-calm', calm);

    // Timed from the startup sound (first impact ~1.05s): a minimum hold, not page load.
    const anchor = window.__AL_STARTUP_AT ?? bootStart;
    const minimum = calm ? 260 : 780;
    const remaining = Math.max(0, minimum - (performance.now() - anchor));
    await wait(remaining);

    bootEl?.classList.add('is-settled');

    if (calm) {
        document.body.classList.remove('al-booting');
        await wait(70);
        bootEl?.classList.add('is-leaving');
        await wait(200);
        bootEl?.remove();
        document.body.classList.remove('al-calm');
        return;
    }

    await wait(180);
    bootEl?.classList.add('is-exiting');

    await wait(240);
    document.body.classList.remove('al-booting');
    document.body.classList.add('al-home-reveal');
    bootEl?.classList.add('is-leaving');

    await wait(980);
    bootEl?.remove();
    document.body.classList.remove('al-home-reveal', 'al-calm');
}

try {
    await Promise.all([markSessionStart(), loadSettings()]);
} catch (err) {
    console.warn('[boot] early state load failed:', err);
}
applyTheme();
applyMotion();
await initLocale();
audio.init();
setDiscordContext('home');

const app = mount(App, { target: document.getElementById('app') });
initWindowTitle();
void finishBoot().then(async () => {
    const { maybePresentImpressions } = await import('./lib/aerolux/impressions/presentation.svelte.js');
    await maybePresentImpressions();
}).catch(() => {});
void initImpressions();

void (async () => {
    try {
        await initHaptics();
        initTouchBar();
        await loadRecents();
        initMenuBridge();
        await initCrashRecovery();
        startAutosaveWatcher();
        void pushLaunchpadOverrides();
    } catch (err) {
        console.warn('[boot] background init failed:', err);
    }

    initialiseDiscordActivity(settings.activity.enabled).catch(() => {});

    checkForUpdate({ promptIfNew: true }).catch(() => {});
})();

invoke('check_vibrancy').then(ok => {
    if (!ok) document.body.classList.add('no-transparency');
}).catch(() => {
    document.body.classList.add('no-transparency');
});

export default app;
