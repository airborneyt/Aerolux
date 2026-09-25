<!-- src/components/studio/controls/TextControl.svelte -->
<script>
let { label = '', value = '', hint = '', maxLength = 128, onchange = () => {} } = $props();
</script>

<div class="txt-wrap">
    <p class="al-label">{label}</p>
    {#if hint}<p class="al-hint-text" style="margin-bottom:6px">{hint}</p>{/if}
    <input class="al-text-input" type="text" value={value} maxlength={maxLength}
        oninput={e => onchange(e.currentTarget.value)} />
</div>

<style>
.txt-wrap { display:flex; flex-direction:column; gap:4px; }
</style>
