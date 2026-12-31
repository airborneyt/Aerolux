<!-- src/App.svelte -->
<script>
import { setDiscordContext } from './lib/aerolux/discord.js';
import { connectBridge } from './stores/bridge.svelte.js';
import { onMount } from 'svelte';
import { audio } from './lib/aerolux/audio';
import { sidebar } from './lib/aerolux/menu.svelte.js';
import { router, navigate } from './stores/router.svelte.js';
import ThemeProvider from './components/shared/ThemeProvider.svelte';
import UnsavedChangesModal from './components/modals/UnsavedChangesModal.svelte';
import RecoveryModal from './components/modals/RecoveryModal.svelte';
import UpdateModal from './components/modals/UpdateModal.svelte';

import ImpressionsPage from './components/pages/ImpressionsPage.svelte';
import HomePage     from './components/pages/HomePage.svelte';
import VelocityPage from './components/pages/VelocityPage.svelte';
import KineticPage  from './components/pages/KineticPage.svelte';
import SettingsPage from './components/pages/SettingsPage.svelte';
import AmbiencePage from './components/pages/AmbiencePage.svelte';
import DocsPage     from './components/pages/DocsPage.svelte';

function whenIdle(fn, timeout = 1200) {
    if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(() => fn(), { timeout });
    } else {
        setTimeout(fn, Math.min(timeout, 300));
    }
}

import { ambience, initAmbience } from './stores/ambience.svelte.js';
import { settings } from './stores/settings.svelte.js';
import { t } from './stores/locale.svelte.js';
import { fly, scale } from 'svelte/transition';
import { backOut, cubicOut } from 'svelte/easing';

import { createAppMenu } from './lib/aerolux/menu.svelte.js';

$effect(() => {
    const page = router.page;
    const context = 
    page === 'velocity' || 
    page === 'kinetic'  || 
    page === 'settings' || 
    page === 'ambience' || 
    page === 'docs'     ? page
                        : 'home';
    setDiscordContext(context);
});

let lastPage = router.page;
let routeEpoch = $state(0);
$effect(() => {
    const page = router.page;
    if (page === lastPage) return;
    lastPage = page;
    routeEpoch += 1;
});

function motionOff() {
    return settings.motion.tier === 'motion-none' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function pageIn(node) {
    if (motionOff()) return { duration: 0 };
    const reduced = settings.motion.tier === 'motion-reduced';
    return fly(node, {
        y: reduced ? 4 : 9,
        duration: reduced ? 130 : 210,
        easing: cubicOut,
    });
}

function pageOut(node) {
    if (motionOff()) return { duration: 0 };
    const reduced = settings.motion.tier === 'motion-reduced';
    return fly(node, {
        y: reduced ? -3 : -5,
        duration: reduced ? 90 : 120,
        easing: cubicOut,
    });
}


const navItems = $derived([
    { page: 'home',     icon: '⌂', label: t('nav.home')     },
    { page: 'velocity', icon: '◈', label: t('nav.velocity')  },
    { page: 'kinetic',  icon: '⟁', label: t('nav.kinetic')   },
]);

onMount(() => {
    setDiscordContext(
        router.page === 'velocity' || router.page === 'kinetic' || router.page === 'settings' || router.page === 'ambience' || router.page === 'docs'
            ? router.page
            : 'home'
    );
    window.__AL_STARTUP_AT = performance.now();
    audio.sfx.play('aerolux');

    whenIdle(() => {
        createAppMenu().catch(err => console.warn('Menu setup failed:', err));
        connectBridge().catch(err => console.warn('Bridge failed to start:', err));
        initAmbience().catch(err => console.warn('Ambience init failed:', err));
    }, 800);
});

</script>

<ThemeProvider />

<div id="aerolux">

{#if router.page === 'impressions'}
    <ImpressionsPage />
{:else}
<div class="al-app-shell" class:sidebar-hidden={!sidebar.sidebarVisible}>

    <aside class="al-sidebar">
        <div style="height: 36px; width: 36px; padding-bottom:8px;" title="😳">
            <svg width="100%" height="100%" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xml:space="preserve" style="fill-rule:evenodd;clip-rule:evenodd;stroke-linejoin:round;stroke-miterlimit:2;">
                <g transform="matrix(0.799607,-0.799607,0.799607,0.799607,-50.123567,407.661071)">
                    <path d="M606.413,96.587C623.91,114.083 501,203.095 501,352C501,379.596 478.596,402 451,402L351,402L301,352L301,252C301,224.404 323.404,202 351,202C499.905,202 588.917,79.09 606.413,96.587Z" style="fill:var(--color-text);"/>
                </g>
                <g transform="matrix(-0.799607,0.799607,-0.799607,-0.799607,1074.123567,616.338929)">
                    <path d="M606.413,96.587C623.91,114.083 501,203.095 501,352C501,379.596 478.596,402 451,402L351,402L301,352L301,252C301,224.404 323.404,202 351,202C499.905,202 588.917,79.09 606.413,96.587Z" style="fill:var(--color-text);"/>
                </g>
                <g transform="matrix(0.799607,0.799607,-0.799607,0.799607,616.338929,-50.123567)">
                    <path d="M606.413,96.587C623.91,114.083 501,203.095 501,352C501,379.596 478.596,402 451,402L351,402L301,352L301,252C301,224.404 323.404,202 351,202C499.905,202 588.917,79.09 606.413,96.587Z" style="fill:var(--color-text);"/>
                </g>
                <g transform="matrix(-0.799607,-0.799607,0.799607,-0.799607,407.661071,1074.123567)">
                    <path d="M606.413,96.587C623.91,114.083 501,203.095 501,352C501,379.596 478.596,402 451,402L351,402L301,352L301,252C301,224.404 323.404,202 351,202C499.905,202 588.917,79.09 606.413,96.587Z" style="fill:var(--color-text);"/>
                </g>
            </svg>
        </div>

        {#each navItems as item}
            <button
                class="al-sidebar-icon {router.page === item.page ? 'active' : ''}"
                onclick={() => navigate(item.page)}
                title={item.label}
            >{item.icon}</button>
        {/each}

        <div class="al-sidebar-spacer"></div>

        <button
            class="al-sidebar-icon {router.page === 'ambience' ? 'active' : ''}"
            in:scale={{ start: 0.5, duration: 300, easing: backOut }}
            onclick={() => navigate('ambience')}
            title={t('nav.ambience')}
        >≋</button>

        <button
            class="al-sidebar-icon {router.page === 'docs' ? 'active' : ''}"
            onclick={() => navigate('docs')}
            title={t('nav.docs')}
        >◫</button>

        <button
            class="al-sidebar-icon {router.page === 'settings' ? 'active' : ''}"
            onclick={() => navigate('settings')}
            title={t('nav.settings')}
        >⚙</button>

    </aside>

    <main class="al-content" class:al-content-home={router.page === 'home'}>
        <div class="al-page-host">
            {#key router.page}
                <div class="al-page-swap" in:pageIn out:pageOut>
                    {#if router.page === 'home'}
                        <HomePage
                            onNewProject={() => navigate('velocity')}
                            onOpenProject={() => {}}
                            onOpenRecent={() => navigate('velocity')}
                        />
                    {:else if router.page === 'velocity'}
                        <VelocityPage />
                    {:else if router.page === 'kinetic'}
                        <KineticPage />
                    {:else if router.page === 'ambience'}
                        <AmbiencePage />
                    {:else if router.page === 'docs'}
                        <DocsPage />
                    {:else if router.page === 'settings'}
                        <SettingsPage />
                    {/if}
                </div>
            {/key}
        </div>

        <UnsavedChangesModal />
        <RecoveryModal />
        <UpdateModal />
    </main>

</div>

{/if}

<div id="al-toasts" aria-live="polite" aria-atomic="false"></div>

{#if routeEpoch > 0 && settings.motion.tier !== 'motion-none'}
    {#key routeEpoch}
        <div
            class="al-route-veil"
            class:is-calm={settings.motion.tier === 'motion-reduced' || motionOff()}
            aria-hidden="true"
        >
            <div class="al-route-veil-mark">
                <span class="al-route-veil-fill"></span>
            </div>
        </div>
    {/key}
{/if}

</div>

<style>
    .al-page-host {
        position: relative;
        height: 100%;
        min-height: 100%;
    }

    .al-page-host > .al-page-swap {
        position: absolute;
        inset: 0;
        min-width: 0;
        overflow-x: hidden;
        overflow-y: auto;
    }

    .al-route-veil {
        position: fixed;
        inset: 0;
        z-index: 80;
        display: grid;
        place-items: center;
        pointer-events: none;
        animation: al-route-veil 620ms cubic-bezier(0.2, 0.7, 0.1, 1) forwards;
    }

    .al-route-veil-mark {
        position: relative;
        width: min(42vw, 430px);
        aspect-ratio: 5002 / 589;
        -webkit-mask-image: url("/brand/aerolux-wordmark-mask.svg");
        mask-image: url("/brand/aerolux-wordmark-mask.svg");
        -webkit-mask-repeat: no-repeat;
        mask-repeat: no-repeat;
        -webkit-mask-position: center;
        mask-position: center;
        -webkit-mask-size: contain;
        mask-size: contain;
        filter: drop-shadow(0 0 28px hsl(var(--accent-h) 90% 62% / 0.45));
        animation: al-route-mark 620ms cubic-bezier(0.2, 0.7, 0.1, 1) forwards;
    }

    .al-route-veil-fill {
        position: absolute;
        inset: 0;
        display: block;
        background: linear-gradient(
            90deg,
            #FFA000 0%,
            #FF0096 18%,
            #6600FF 38%,
            #2f2bff 56%,
            #7FB0FF 76%,
            #FFA000 100%
        );
        background-size: 300% 100%;
        animation: al-route-sweep 620ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }

    .al-route-veil.is-calm {
        animation-duration: 380ms;
        background:
            radial-gradient(ellipse 52% 44% at 50% 47%,
                color-mix(in srgb, var(--color-bg-solid) 72%, transparent),
                transparent 80%);
    }
    .al-route-veil.is-calm .al-route-veil-mark { animation-duration: 380ms; }
    .al-route-veil.is-calm .al-route-veil-fill {
        animation: none;
        background: hsl(var(--accent-h) 88% 68% / 0.9);
        background-size: 100% 100%;
    }

    @keyframes al-route-veil {
        0%   { opacity: 0.88; }
        18%  { opacity: 1; }
        54%  { opacity: 0.78; }
        100% { opacity: 0; }
    }

    @keyframes al-route-mark {
        0%   { opacity: 0; transform: scale(1.08) translateY(4px); }
        18%  { opacity: 0.98; transform: scale(1) translateY(0); }
        64%  { opacity: 0.74; }
        100% { opacity: 0; transform: scale(0.985) translateY(-2px); }
    }

    @keyframes al-route-sweep {
        0%   { background-position: 300% 50%; }
        100% { background-position: -90% 50%; }
    }

    @media (prefers-reduced-motion: reduce) {
        .al-route-veil { animation-duration: 380ms; }
        .al-route-veil-mark { animation-duration: 380ms; }
        .al-route-veil-fill {
            animation: none;
            background: hsl(var(--accent-h) 88% 68% / 0.9);
            background-size: 100% 100%;
        }
    }
</style>
