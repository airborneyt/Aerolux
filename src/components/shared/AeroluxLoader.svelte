<!-- src/components/shared/AeroluxLoader.svelte -->
<script>
import { fade } from 'svelte/transition';
import { t } from '../../stores/locale.svelte.js';
import { settings } from '../../stores/settings.svelte.js';

let {
    open = false,
    label = undefined,
} = $props();

const instant = $derived(
    settings.motion.tier === 'motion-none' ||
    (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
);
</script>

{#if open}
    <div
        class="al-loader"
        role="status"
        aria-live="polite"
        aria-busy="true"
        aria-label={label ?? t('common.loading')}
        in:fade={{ duration: instant ? 0 : 160 }}
        out:fade={{ duration: instant ? 0 : 220 }}
    >
        <div class="al-loader-ribbon al-loader-ribbon-a" aria-hidden="true"></div>
        <div class="al-loader-ribbon al-loader-ribbon-b" aria-hidden="true"></div>
        <div class="al-loader-orbit al-loader-orbit-a" aria-hidden="true">
            <div class="al-loader-orbit-arc"></div>
        </div>
        <div class="al-loader-orbit al-loader-orbit-b" aria-hidden="true">
            <div class="al-loader-orbit-arc"></div>
        </div>
        <div class="al-loader-aurora" aria-hidden="true"></div>
        <div class="al-loader-vignette" aria-hidden="true"></div>
        <div class="al-loader-mark" aria-hidden="true">
            <span class="al-loader-fill"></span>
        </div>
    </div>
{/if}

<style>
.al-loader {
    position: fixed;
    inset: 0;
    z-index: 9000;
    display: grid;
    place-items: center;
    overflow: hidden;
    isolation: isolate;
    background: color-mix(in srgb, var(--color-bg-solid) 62%, transparent);
    -webkit-backdrop-filter: blur(30px) saturate(1.12) brightness(0.94);
    backdrop-filter: blur(30px) saturate(1.12) brightness(0.94);
}

:global(.light) .al-loader {
    background: color-mix(in srgb, var(--color-bg-solid) 58%, transparent);
    -webkit-backdrop-filter: blur(30px) saturate(1.06) brightness(1.04);
    backdrop-filter: blur(30px) saturate(1.06) brightness(1.04);
}

:global(body.no-transparency) .al-loader {
    background: var(--color-bg-solid);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
}

.al-loader-ribbon {
    position: absolute;
    inset: -55% -75%;
    z-index: 0;
    pointer-events: none;
    opacity: 0.5;
    filter: blur(34px);
    will-change: transform;
}

.al-loader-ribbon-a {
    background: linear-gradient(
        102deg,
        transparent 34%,
        rgba(255, 255, 255, 0.045) 43%,
        rgba(184, 194, 235, 0.07) 50%,
        rgba(255, 238, 208, 0.045) 57%,
        transparent 68%);
    animation: al-loader-ribbon-a 26s ease-in-out infinite alternate;
}

.al-loader-ribbon-b {
    background: linear-gradient(
        74deg,
        transparent 30%,
        rgba(196, 206, 255, 0.055) 45%,
        rgba(255, 255, 255, 0.035) 53%,
        transparent 66%);
    animation: al-loader-ribbon-b 34s ease-in-out infinite alternate;
}

:global(.light) .al-loader-ribbon { opacity: 0.45; }
:global(.light) .al-loader-ribbon-a {
    background: linear-gradient(
        102deg,
        transparent 34%,
        rgba(96, 88, 72, 0.035) 43%,
        rgba(88, 94, 130, 0.055) 50%,
        rgba(120, 98, 60, 0.04) 57%,
        transparent 68%);
}
:global(.light) .al-loader-ribbon-b {
    background: linear-gradient(
        74deg,
        transparent 30%,
        rgba(80, 88, 120, 0.045) 45%,
        rgba(60, 52, 40, 0.03) 53%,
        transparent 66%);
}

.al-loader-orbit {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 0;
    width: min(126vw, 1680px);
    aspect-ratio: 1;
    pointer-events: none;
    transform-origin: center;
}

.al-loader-orbit-a {
    transform: translate(-50%, -50%) scaleY(0.58) rotate(-13deg);
}

.al-loader-orbit-b {
    width: min(94vw, 1240px);
    transform: translate(-50%, -50%) scaleY(0.74) rotate(17deg);
}

.al-loader-orbit-arc {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    filter: blur(14px);
    -webkit-mask-image: radial-gradient(closest-side,
        transparent 54%, #000 62%, #000 74%, transparent 83%);
    mask-image: radial-gradient(closest-side,
        transparent 54%, #000 62%, #000 74%, transparent 83%);
}

.al-loader-orbit-a .al-loader-orbit-arc {
    background: conic-gradient(
        from 0deg,
        transparent 0 40%,
        rgba(255, 235, 198, 0.15) 50%,
        rgba(190, 198, 255, 0.17) 58%,
        rgba(255, 255, 255, 0.09) 65%,
        transparent 75% 100%);
    animation: al-loader-orbit-spin 46s linear infinite;
}

.al-loader-orbit-b .al-loader-orbit-arc {
    background: conic-gradient(
        from 180deg,
        transparent 0 52%,
        rgba(196, 205, 255, 0.12) 62%,
        rgba(255, 255, 255, 0.07) 70%,
        transparent 80% 100%);
    animation: al-loader-orbit-spin-rev 62s linear infinite;
}

:global(.light) .al-loader-orbit-a .al-loader-orbit-arc {
    background: conic-gradient(
        from 0deg,
        transparent 0 40%,
        rgba(126, 108, 74, 0.10) 50%,
        rgba(100, 106, 150, 0.10) 58%,
        rgba(70, 64, 52, 0.06) 65%,
        transparent 75% 100%);
}

:global(.light) .al-loader-orbit-b .al-loader-orbit-arc {
    background: conic-gradient(
        from 180deg,
        transparent 0 52%,
        rgba(96, 102, 140, 0.08) 62%,
        rgba(70, 64, 52, 0.05) 70%,
        transparent 80% 100%);
}

.al-loader-aurora {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background:
        radial-gradient(ellipse 52% 40% at 50% 46%,
            color-mix(in srgb, var(--color-text) 6%, transparent),
            transparent 70%),
        radial-gradient(ellipse 40% 30% at 30% 72%,
            color-mix(in srgb, var(--color-accent) 5%, transparent),
            transparent 72%);
    animation: al-loader-breathe 4.6s ease-in-out infinite;
}

.al-loader-vignette {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background: radial-gradient(ellipse 66% 56% at 50% 50%,
        transparent 38%,
        rgba(0, 0, 0, 0.14) 82%,
        rgba(0, 0, 0, 0.26) 100%);
}

:global(.light) .al-loader-vignette {
    background: radial-gradient(ellipse 66% 56% at 50% 50%,
        transparent 42%,
        rgba(60, 50, 36, 0.05) 82%,
        rgba(40, 32, 22, 0.09) 100%);
}

.al-loader-mark {
    position: relative;
    z-index: 1;
    width: min(46vw, 380px);
    aspect-ratio: 5002 / 589;
    -webkit-mask-image: url("/brand/aerolux-wordmark-mask.svg");
    mask-image: url("/brand/aerolux-wordmark-mask.svg");
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    -webkit-mask-position: center;
    mask-position: center;
    -webkit-mask-size: contain;
    mask-size: contain;
    filter: drop-shadow(0 0 24px var(--color-accent-glow));
}

.al-loader-fill {
    position: absolute;
    inset: 0;
    display: block;
    background: linear-gradient(
        90deg,
        #ffd27a 0%,
        #e5a2d8 18%,
        #b9a6ff 38%,
        #7fb0ff 56%,
        #e8c17a 76%,
        #ffd27a 100%
    );
    background-size: 280% 100%;
    animation: al-loader-sweep 1.5s linear infinite;
}

@keyframes al-loader-sweep {
    0%   { background-position: 280% 50%; }
    100% { background-position: 0% 50%; }
}

@keyframes al-loader-breathe {
    0%, 100% { opacity: 0.82; transform: scale(1); }
    50%      { opacity: 1;    transform: scale(1.035); }
}

@keyframes al-loader-ribbon-a {
    0%   { transform: translate3d(-8%, 4%, 0) rotate(-8deg) scale(1.02); }
    100% { transform: translate3d(9%, -5%, 0) rotate(-1deg) scale(1.12); }
}

@keyframes al-loader-ribbon-b {
    0%   { transform: translate3d(7%, -6%, 0) rotate(9deg) scale(1.10); }
    100% { transform: translate3d(-7%, 5%, 0) rotate(2deg) scale(0.98); }
}

@keyframes al-loader-orbit-spin {
    to { transform: rotate(360deg); }
}

@keyframes al-loader-orbit-spin-rev {
    to { transform: rotate(-360deg); }
}

@media (max-width: 720px) {
    .al-loader-mark { width: min(76vw, 320px); }
}

:global(body.motion-reduced) .al-loader-ribbon,
:global(body.motion-reduced) .al-loader-orbit-arc,
:global(body.motion-reduced) .al-loader-aurora,
:global(body.motion-reduced) .al-loader-fill,
:global(body.motion-none) .al-loader-ribbon,
:global(body.motion-none) .al-loader-orbit-arc,
:global(body.motion-none) .al-loader-aurora,
:global(body.motion-none) .al-loader-fill { animation: none; }
@media (prefers-reduced-motion: reduce) {
    .al-loader-ribbon,
    .al-loader-orbit-arc,
    .al-loader-aurora,
    .al-loader-fill { animation: none; }
}
</style>
