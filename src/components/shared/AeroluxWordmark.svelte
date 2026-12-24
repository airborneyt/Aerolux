<!-- src/components/shared/AeroluxWordmark.svelte -->
<script>
  import { WORDMARK_SVG } from '../../lib/aerolux/home/ambient/logoAssets.js';

  let { class: className = '', label = 'Aerolux' } = $props();
</script>

<div class="al-brand-wordmark {className}" role="img" aria-label={label}>
  {@html WORDMARK_SVG}
</div>

<style>
  .al-brand-wordmark {
    display: block;
    color: var(--color-text);
    line-height: 0;
  }
  .al-brand-wordmark :global(svg) {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
</style>
