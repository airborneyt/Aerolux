<!-- src/components/modals/PaletteImportModal.svelte -->
<script>
import { open } from "@tauri-apps/plugin-dialog";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { onMount } from "svelte";
import { parseImportedPalette } from "../../lib/aerolux/velocity/import-logic";
import { DEFAULT_PALETTE } from "../../lib/aerolux/velocity/palette";
import { showToast } from "../../lib/aerolux/toast";
import { t } from "../../stores/locale.svelte.js";

let { open:modalOpen = $bindable(false), onImport = () => {} } = $props();

let status              = $state('');
let statusOk            = $state(false);
let confirmDisabled   = $state(true);
let isDragging          = $state(false);

let pendingPalette      = null;
let pendingPaletteIndex = null;

onMount(() => {
    let unlisten;
    let disposed = false;
    getCurrentWebview().onDragDropEvent(async event => {
        if (!modalOpen || event.payload.type !== 'drop') return;
        const path = event.payload.paths?.[0];
        if (!path) return;
        const name = path.split(/[\\/]/).pop() ?? '';
        try { handleText(await readTextFile(path), name); }
        catch (err) {
            status = t('modals.import.couldNotReadFile', { error: err.message });
            statusOk = false;
            confirmDisabled = true;
        }
    }).then(stop => { if (disposed) stop(); else unlisten = stop; });
    return () => { disposed = true; unlisten?.(); };
});

function normalizePalette(palette) {
    const out = new Array(128);

    for (let i = 0; i < 128; i++) {
        out[i] = palette[i] ?? [0, 0, 0];
    }

    return out;
}

function handleText(text, filename = '') {
    try {
        const result = parseImportedPalette(text);
        pendingPalette = normalizePalette(result.palette);
        pendingPaletteIndex = result.id;
        status          = filename ? t('modals.palette.paletteParsedNamed', { name: filename }) : t('modals.palette.paletteParsed');
        statusOk        = true;
        confirmDisabled = false;
    } catch(err) {
        status          = '✗ ' + err.message;
        statusOk        = false;
        confirmDisabled = true;
        pendingPalette      = null;
        pendingPaletteIndex = null;
    }
}

async function browse() {
    const path = await open({
        multiple: false,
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
    const text = await file.text();
    handleText(text, file.name);
}

function confirm() {
    if (!pendingPalette) return;

    showToast(t('modals.palette.paletteImported'), 'success');
    onImport?.(pendingPalette);
    closeModal();

    pendingPalette = null;
}

export function resetPalette() {
  onImport?.(DEFAULT_PALETTE);
  closeModal();
}

function closeModal() {
    modalOpen       = false;
    status          = '';
    statusOk        = false;
    confirmDisabled = true;
    pendingPaletteIndex = null;
}
</script>

{#if modalOpen}
    <div class="al-modal-overlay" onclick={closeModal}>
        <div class="al-modal" onclick={e => e.stopPropagation()}>

            <button class="al-modal-close" onclick={closeModal}>×</button>

            <h2 style="margin-bottom:4px">{t('modals.palette.title')}</h2>
            <p class="al-dim" style="margin-bottom:20px;font-size:12px">
                {t('modals.palette.subtitle')}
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
                    {t('modals.palette.dropHere')}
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
                    {t('modals.palette.loadPalette')}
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
