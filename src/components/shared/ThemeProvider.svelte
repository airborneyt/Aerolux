<!-- src/components/shared/ThemeProvider.svelte -->
<script>
import { onMount } from 'svelte';
import { applyTheme, refreshAppearanceMode } from '../../stores/theme.svelte.js';
import { settings } from '../../stores/settings.svelte.js';
import { detectMotion } from '../../stores/motion.svelte.js';

onMount(() => {
    // listen for OS theme change while app is open
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if (settings.theme.mode === 'system') refreshAppearanceMode(); };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
});

// keep DOM in sync reactively whenever theme state changes
$effect(() => {
    const _deps = [
        ...Object.values(settings.theme), settings.motion.speed,
    ];
    applyTheme();
});
</script>
