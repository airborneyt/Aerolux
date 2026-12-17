<!-- src/components/studio/controls/ClipImportControl.svelte -->
<script>
import { open } from '@tauri-apps/plugin-dialog';
import { readFile } from '@tauri-apps/plugin-fs';
import { showToast } from '../../../lib/aerolux/toast.js';
import { parseClipFile } from '../../../lib/aerolux/kinetic/clipImport.js';
import { t, formatNumber } from '../../../stores/locale.svelte.js';

let { label = '', value = null, onchange = () => {} } = $props();

let loading  = $state(false);
let fileName = $state(null);
const displayName = $derived(value ? (fileName ?? t('studio.clip.loadedClip')) : t('studio.clip.noFileLoaded'));

async function importFile() {
    const path = await open({
        multiple: false,
        filters:  [{ name: 'MIDI', extensions: ['mid', 'midi'] }],
    });
    if (!path) return;

    loading = true;
    try {
        const bytes  = await readFile(path);
        const parsed = parseClipFile(bytes);

        fileName = path.split('/').pop() ?? path.split('\\').pop() ?? 'clip.mid';
        onchange(parsed);

        const noteCount = new Set(parsed.noteOns.map(e => e.noteNum)).size;
        showToast(
            t('studio.clip.loadedSummary', { tracks: formatNumber(parsed.numTrks), events: formatNumber(parsed.noteOns.length), notes: formatNumber(noteCount), bpm: formatNumber(Math.round(parsed.bpm)) }),
            'success', 4000
        );
    } catch (err) {
        showToast(t('studio.clip.importFailed', { error: err.message }), 'error');
    } finally {
        loading = false;
    }
}

function clearFile() {
    fileName = null;
    onchange(null);
}

const hasClip = $derived(!!value?.noteOns?.length);
</script>

<div class="cic-wrap">
    {#if label}<p class="al-label">{label}</p>{/if}
    <div class="cic-row">
        <button class="al-btn al-btn-blue" type="button" onclick={importFile} disabled={loading}>
            {loading ? t('common.loading') : hasClip ? t('studio.clip.replaceMidi') : t('studio.clip.importMidi')}
        </button>
        {#if hasClip}
            <button class="al-btn al-btn-danger" type="button" onclick={clearFile} aria-label={t('studio.clip.clearAria')} title={t('studio.clip.clearAria')}>{t('studio.clip.clear')}</button>
        {/if}
    </div>
    <p class="al-hint-text">{displayName}</p>
    {#if hasClip}
        <p class="al-hint-text">
            {t('studio.clip.details', { tracks: formatNumber(value.numTrks), events: formatNumber(value.noteOns.length), bpm: formatNumber(Math.round(value.bpm)), seconds: formatNumber(value.durationSec, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}
        </p>
    {/if}
</div>

<style>
.cic-wrap { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
.cic-row  { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.cic-row :global(.al-btn) { min-height: 32px; }
.cic-wrap .al-hint-text { margin: 0; overflow-wrap: anywhere; }
</style>
