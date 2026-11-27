<script>
import VirtualLP from '../shared/VirtualLP.svelte';
import { subscribeFrame } from '../../lib/aerolux/frameTicker.js';

let { frames = [], size = 140, paused = false } = $props();

const FRAME_MS = 250;

let el = $state(null);
let visible = $state(false);
let i = $state(0);

// Culling: only previews inside the scroll viewport subscribe to the shared ticker.
$effect(() => {
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { visible = true; return; }
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    io.observe(el);
    return () => io.disconnect();
});

$effect(() => {
    if (paused || !visible || frames.length < 2) return;
    let last = null, acc = 0;
    return subscribeFrame(now => {
        if (last === null) { last = now; return; }
        acc += now - last;
        last = now;
        if (acc >= FRAME_MS) {
            acc %= FRAME_MS;
            i = (i + 1) % frames.length;
        }
    });
});

const colours = $derived(frames.length ? (frames[i % frames.length] ?? new Map()) : new Map());
</script>

<div class="alp" style="width:{size}px;height:{size}px" bind:this={el}>
    <VirtualLP sysexColors={colours} {size} interactive={false} progmenu={false} />
</div>

<style>
.alp { display: block; }
</style>