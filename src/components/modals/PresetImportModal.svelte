<!-- src/components/modals/PresetImportModal.svelte -->
<script>
import { open } from '@tauri-apps/plugin-dialog';
import { readTextFile, readDir } from '@tauri-apps/plugin-fs';
import { showToast } from '../../lib/aerolux/toast.js';
import { importPresetsJSON } from '../../lib/aerolux/velocity/presets.js';
import { t } from '../../stores/locale.svelte.js';

let { open: modalOpen = $bindable(false), onImported = () => {} } = $props();

let status = $state('');
let statusOk = $state(false);
let confirmDisabled = $state(true);
let isDragging = $state(false);
let pendingFiles = [];

function resetState() {
    status = '';
    statusOk = false;
    confirmDisabled = true;
    pendingFiles = [];
}

function closeModal() {
    modalOpen = false;
    resetState();
}

function handleText(text, filename = '', mode = 'gradient') {
    pendingFiles.push({
        text,
        name: filename.replace(/\.[^.]+$/, '') || t('modals.preset.importedGradientName'),
        mode
    });

    status = t('modals.preset.presetsReady', { count: pendingFiles.length });
    statusOk = true;
    confirmDisabled = false;
}

async function collectFolder(folderPath) {
    const entries = await readDir(folderPath);
    for (const entry of entries) {
        const fullPath = `${folderPath}/${entry.name}`;
        const name = entry.name ?? '';
        const lower = name.toLowerCase();
        if (entry.children) {
            await collectFolder(fullPath);
            continue;
        }
        if (
            !lower.endsWith('.txt') &&
            !lower.endsWith('.json')
        ) continue;
        const text = await readTextFile(fullPath);
        handleText(
            text,
            name,
            lower.endsWith('.json') ? 'json' : 'gradient'
        );
    }
}

async function browse() {
    pendingFiles = [];
    const selection = await open({
        multiple: true,
        filters: [{ name: t('modals.preset.dialogFilterName'), extensions: ['json', 'txt'] }]
    });
    if (!selection) return;
    const paths = Array.isArray(selection)
        ? selection
        : [selection];
    try {
        for (const path of paths) {
        const text = await readTextFile(path);
        const name =
            path.split('/').pop() ??
            path.split('\\').pop() ??
            '';
        const mode =
            name.toLowerCase().endsWith('.json')
                ? 'json'
                : 'gradient';
        handleText(text, name, mode);
    }
    } catch (err) {
        status = t('modals.import.couldNotReadFile', { error: err.message });
        statusOk = false;
        confirmDisabled = true;
    }
}

async function browseFolder() {
    const folder = await open({
        directory: true
    });
    if (!folder) return;
    try {
        pendingFiles = [];

        await collectFolder(folder);
    } catch (err) {
        status = t('modals.preset.couldNotReadFolder', { error: err.message });
        statusOk = false;
        confirmDisabled = true;
    }
}

function onDragover(e) { e.preventDefault(); isDragging = true; }
function onDragLeave() { isDragging = false; }
async function onDrop(e) {
    pendingFiles = [];
    e.preventDefault();
    isDragging = false;
    const files = e.dataTransfer?.files;
    if (!files?.length) return;
    for (const file of files) {
        const lower = file.name.toLowerCase();
        if (
            !lower.endsWith('.txt') &&
            !lower.endsWith('.json')
        ) {
            continue;
        }
        const text = await file.text();
        handleText(
            text,
            file.name,
            lower.endsWith('.json')
                ? 'json'
                : 'gradient'
        );
    }
}

async function confirm() {
    if (pendingFiles.length === 0) return;
    let imported = 0;
    let skipped = 0;
    for (const file of pendingFiles) {
        try {
            const result = await importPresetsJSON(file.text, file.name);
            if (result.storageError) {
                showToast(
                    t('modals.preset.importFailedFor', { name: file.name, error: result.storageError }),
                    'error',
                    5000
                );
                continue;
            }
            imported += result.imported;
            skipped += result.skipped;
        } catch (err) {
            showToast(
                t('modals.preset.importCrashedFor', { name: file.name, error: err.message }),
                'error',
                5000
            );
        }
    }
    showToast(
        skipped ? t('modals.preset.importedWithSkipped', { count: imported, skipped }) : t('modals.preset.imported', { count: imported }),
        'success',
        4000
    );
    onImported?.();
    closeModal();
}
</script>

{#if modalOpen}
    <div class="al-modal-overlay" onclick={closeModal}>
        <div class="al-modal" onclick={e => e.stopPropagation()}>
            <button class="al-modal-close" onclick={closeModal}>×</button>
            <h2 style="margin-bottom:4px">{t('modals.preset.title')}</h2>
            <p class="al-dim" style="margin-bottom:20px;font-size:12px">
                {t('modals.preset.subtitle')}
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
                <p style="font-size:13px;margin-bottom:4px;color:var(--color-text-secondary)">{t('modals.import.dropHere')}</p>
                <p class="al-dim" style="margin-bottom:16px">{t('shared.or')}</p>
                <button class="al-btn al-btn-blue" onclick={e => { e.stopPropagation(); browse(); }}>{t('shared.browseFiles')}</button>
                <button class="al-btn al-btn-blue" onclick={e => {e.stopPropagation(); browseFolder();}}>{t('modals.preset.browseFolder')}</button>
            </div>

            <p class="import-status {statusOk ? 'ok' : status ? 'err' : ''}">{status}</p>

            <div style="display:flex;gap:8px;margin-top:16px">
                <button class="al-btn al-btn-blue" disabled={confirmDisabled} onclick={confirm}>{t('modals.preset.importPresetButton')}</button>
                <button class="al-btn" onclick={closeModal}>{t('common.cancel')}</button>
            </div>
        </div>
    </div>
{/if}

<style>
.import-dropzone {
    border: 2px dashed var(--color-border-bright);
    border-radius: var(--radius-lg);
    padding: 40px 24px;
    text-align: center;
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease;
    margin-bottom: 12px;
    user-select: none;
}
.import-dropzone:hover,
.import-dropzone.drag-active {
    border-color: var(--color-accent);
    background: var(--color-accent-subtle);
}
.import-status {
    min-height: 16px;
    font-size: 12px;
    text-align: center;
    color: var(--color-text-dim);
    transition: color 0.15s ease;
}
.import-status.ok { color: var(--color-success); }
.import-status.err { color: var(--color-danger); }
</style>
