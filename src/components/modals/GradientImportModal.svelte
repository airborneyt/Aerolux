<!-- src/components/modals/GradientImportModal.svelte -->
<script>
import { trackImpressionsEvent } from '../../lib/aerolux/impressions/index.js';
import { open }         from '@tauri-apps/plugin-dialog';
import { readTextFile } from '@tauri-apps/plugin-fs';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { onMount } from 'svelte';
import { editor }       from '../../stores/velocity.svelte.js';
import { pushUndo }     from '../../stores/velocityActions.svelte.js';
import { parseImportedGradient } from '../../lib/aerolux/velocity/import-logic.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { t } from '../../stores/locale.svelte.js';

let { open: modalOpen = $bindable(false) } = $props();

let status          = $state('');
let statusOk        = $state(false);
let confirmDisabled = $state(true);
let isDragging      = $state(false);

let pendingStops  = null;
let pendingSteps  = null;
let pendingNextId = null;

onMount(() => {
    let unlisten;
    let disposed = false;
    getCurrentWebview().onDragDropEvent(async event => {
        if (!modalOpen || event.payload.type !== 'drop') return;
        const path = event.payload.paths?.[0];
        if (!path) return;
        const name = path.split(/[\\/]/).pop() ?? '';
        if (!name.toLowerCase().endsWith('.txt')) {
            status = t('modals.import.dropTxtError');
            statusOk = false;
            confirmDisabled = true;
            return;
        }
        try { handleText(await readTextFile(path), name); }
        catch (err) {
            status = t('modals.import.couldNotReadFile', { error: err.message });
            statusOk = false;
            confirmDisabled = true;
        }
    }).then(stop => { if (disposed) stop(); else unlisten = stop; });
    return () => { disposed = true; unlisten?.(); };
});

function handleText(text, filename = '') {
    try {
        const result = parseImportedGradient(text, editor.palette.length, 0);
        pendingStops  = result.stops;
        pendingSteps  = result.steps;
        pendingNextId = result.nextId;
        status          = filename ? t('modals.import.stopsDetectedNamed', { name: filename, count: result.stops.length }) : t('modals.import.stopsDetected', { count: result.stops.length });
        statusOk        = true;
        confirmDisabled = false;
    } catch (err) {
        status          = '✗ ' + err.message;
        statusOk        = false;
        confirmDisabled = true;
        pendingStops = pendingSteps = pendingNextId = null;
    }
}

async function browse() {
    const path = await open({
        multiple: false,
        filters:  [{ name: t('modals.import.dialogFilterName'), extensions: ['txt'] }],
    });
    if (!path) return;
    try {
        const text = await readTextFile(path);
        const name = path.split('/').pop() ?? path.split('\\').pop() ?? '';
        handleText(text, name);
    } catch (err) {
        status   = t('modals.import.couldNotReadFile', { error: err.message });
        statusOk = false;
        confirmDisabled = true;
    }
}

function onDragover(e) { e.preventDefault(); isDragging = true; }
function onDragLeave() { isDragging = false; }
async function onDrop(e) {
    e.preventDefault();
    isDragging = false;
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (!file.name.endsWith('.txt')) {
        status = t('modals.import.dropTxtError');
        statusOk = false;
        confirmDisabled = true;
        return;
    }
    const text = await file.text();
    handleText(text, file.name);
}

function confirm() {
    if (!pendingStops) return;
    pushUndo();
    editor.stops   = pendingStops;
    editor.steps   = Math.max(2, Math.min(32, pendingSteps));
    editor.nextId  = pendingNextId;
    editor.selStop = pendingStops[0].id;
    trackImpressionsEvent('transfer.import', { format: 'gradient' });
    showToast(t('modals.import.gradientImported'), 'success');
    closeModal();
}

function closeModal() {
    modalOpen       = false;
    status          = '';
    statusOk        = false;
    confirmDisabled = true;
    pendingStops = pendingSteps = pendingNextId = null;
}
</script>

{#if modalOpen}
    <div class="al-modal-overlay" onclick={closeModal}>
        <div class="al-modal" onclick={e => e.stopPropagation()}>

            <button class="al-modal-close" onclick={closeModal}>×</button>

            <h2 style="margin-bottom:4px">{t('modals.import.title')}</h2>
            <p class="al-dim" style="margin-bottom:20px;font-size:12px">
                {t('modals.import.subtitle')}
            </p>

            <div
                class="import-dropzone {isDragging ? 'drag-active' : ''}"
                onclick={browse}
                ondragover={onDragover}
                ondragleave={onDragLeave}
                ondrop={onDrop}
                role="button"
                tabindex="0"
                onkeydown={e => e.key === 'Enter' && browse()}
            >
                <div style="font-size:32px;margin-bottom:8px">📂</div>
                <p style="font-size:13px;margin-bottom:4px;color:var(--color-text-secondary)">
                    {t('modals.import.dropHere')}
                </p>
                <p class="al-dim" style="margin-bottom:16px">{t('shared.or')}</p>
                <button class="al-btn al-btn-blue"
                    onclick={e => { e.stopPropagation(); browse(); }}>
                    {t('shared.browseFiles')}
                </button>
            </div>

            <p class="import-status {statusOk ? 'ok' : status ? 'err' : ''}">
                {status}
            </p>

            <div style="display:flex;gap:8px;margin-top:16px">
                <button class="al-btn al-btn-blue"
                    disabled={confirmDisabled}
                    onclick={confirm}>
                    {t('modals.import.loadGradient')}
                </button>
                <button class="al-btn" onclick={closeModal}>{t('common.cancel')}</button>
            </div>

        </div>
    </div>
{/if}

<style>
.import-dropzone {
    border:        2px dashed var(--color-border-bright);
    border-radius: var(--radius-lg);
    padding:       40px 24px;
    text-align:    center;
    cursor:        pointer;
    transition:    border-color 0.15s ease, background 0.15s ease;
    margin-bottom: 12px;
    user-select:   none;
}
.import-dropzone:hover,
.import-dropzone.drag-active {
    border-color: var(--color-accent);
    background:   var(--color-accent-subtle);
}
.import-status {
    min-height:  16px;
    font-size:   12px;
    text-align:  center;
    color:       var(--color-text-dim);
    transition:  color 0.15s ease;
}
.import-status.ok  { color: var(--color-success); }
.import-status.err { color: var(--color-danger);  }
</style>
