<!-- src/components/ambience/ModelPanel.svelte -->
<script>
import { onMount } from 'svelte';
import { showToast } from '../../lib/aerolux/toast.js';
import {
    models, ambienceUi, act, refreshModels, downloadModel, removeModel,
} from '../../stores/ambience.svelte.js';
import { t, formatNumber, formatPercent } from '../../stores/locale.svelte.js';

onMount(async () => {
    try {
        await refreshModels();
    } catch (e) {
        console.warn('Model status unavailable:', e);
    }
});

const mb = bytes => t('ambience.model.sizeMb', { value: formatNumber(bytes / 1_000_000, { minimumFractionDigits: bytes >= 10_000_000 ? 1 : 2, maximumFractionDigits: bytes >= 10_000_000 ? 1 : 2 }) });
const busyId = $derived(Object.keys(models.progress).find(id => models.progress[id]?.percent < 100) ?? null);

function download(m) {
    act(async () => {
        await downloadModel(m.id);
        showToast(t('toasts.ambience.modelInstalled', { name: m.name }), 'success', 2200);
    });
}
</script>

<div class="model-panel">
    <div class="row">
        <span class="caption grow" title={models.manifest_url}>{t('ambience.model.packsCaption')}</span>
        <button class="al-btn al-btn-sm al-btn-ghost" disabled={ambienceUi.busy} onclick={() => act(() => refreshModels())}>{t('ambience.action.refresh')}</button>
    </div>

    {#if models.manifest_error}
        <p class="err" role="alert">{t('ambience.model.manifestUnavailable', { error: models.manifest_error })}</p>
    {/if}

    {#if models.available.length || models.installed.length}
        <div class="insight-grid">
            {#if models.available.length}
                <section class="al-group insight-card wide">
                    <header class="al-group-head">
                        <h3 class="al-group-title">{t('ambience.model.packs')}</h3>
                    </header>
                    <div class="card-body">
                        <ul class="model-list">
                            {#each models.available as m (m.id + '@' + m.version)}
                                {@const prog = models.progress[m.id]}
                                <li class="model-row">
                                    <div class="model-main">
                                        <span class="model-name">{m.name} <span class="dim">{t('ambience.model.versionLine', { version: m.version, size: mb(m.size_bytes), licence: m.licence || t('ambience.model.seeRelease') })}</span></span>
                                        <span class="dim">{m.kind} · {m.model_arch}{m.description ? ` · ${m.description}` : ''}</span>
                                        {#each m.warnings as w (w)}<span class="warn">{w}</span>{/each}
                                        {#if m.installed_version}
                                            <span class="dim ok">{m.update_available ? t('ambience.model.installedUpdateAvailable', { version: m.installed_version }) : t('ambience.model.installedVersion', { version: m.installed_version })}</span>
                                        {/if}
                                        {#if !m.runnable && m.compatible}
                                            <span class="dim">{t('ambience.model.storedLocally')}</span>
                                        {/if}
                                    </div>
                                    <div class="model-actions">
                                        {#if prog}
                                            <span class="prog-label">{t('ambience.model.progressLine', { percent: formatPercent(prog.percent / 100), downloaded: mb(prog.downloaded), total: mb(prog.total) })}</span>
                                            <span class="prog-track"><span class="prog-fill" style="transform: scaleX({prog.percent / 100})"></span></span>
                                        {:else if m.update_available}
                                            <button class="al-btn al-btn-sm" disabled={!m.compatible || ambienceUi.busy} onclick={() => download(m)}>{t('ambience.model.update')}</button>
                                        {:else if !m.installed_version}
                                            <button class="al-btn al-btn-sm" disabled={!m.compatible || !!busyId || ambienceUi.busy} onclick={() => download(m)}>{t('ambience.model.download')}</button>
                                        {/if}
                                        {#if m.installed_version}
                                            <button
                                                class="al-btn al-btn-sm al-btn-ghost danger"
                                                disabled={ambienceUi.busy}
                                                onclick={() => { if (window.confirm(t('ambience.model.removeAllConfirm', { name: m.name }))) act(() => removeModel(m.id), t('toasts.ambience.modelRemoved')); }}
                                            >{t('common.remove')}</button>
                                        {/if}
                                    </div>
                                </li>
                            {/each}
                        </ul>
                    </div>
                </section>
            {/if}

            {#if models.installed.length}
                <section class="al-group insight-card wide">
                    <header class="al-group-head">
                        <h3 class="al-group-title">{t('ambience.model.installed')}</h3>
                    </header>
                    <div class="card-body">
                        <ul class="model-list">
                            {#each models.installed as m (m.id + '@' + m.version)}
                                <li class="model-row">
                                    <div class="model-main">
                                        <span class="model-name">{m.name} <span class="dim">v{m.version} · {mb(m.size_bytes)}</span></span>
                                        <span class="dim">{t('ambience.model.installedStatus', { checksum: m.verified ? t('ambience.model.checksumVerified') : t('ambience.model.checksumMissing'), type: m.runnable ? t('ambience.model.runnable') : t('ambience.model.storedOnly') })}</span>
                                    </div>
                                    <div class="model-actions">
                                        <button
                                            class="al-btn al-btn-sm al-btn-ghost danger"
                                            disabled={ambienceUi.busy}
                                            onclick={() => { if (window.confirm(t('ambience.model.removeConfirm', { name: m.name }))) act(() => removeModel(m.id), t('toasts.ambience.modelRemoved')); }}
                                        >{t('common.remove')}</button>
                                    </div>
                                </li>
                            {/each}
                        </ul>
                    </div>
                </section>
            {/if}
        </div>
    {:else if !models.manifest_error}
        <p class="caption">{t('ambience.model.nonePublished')}</p>
    {/if}

    <p class="hint">{t('ambience.model.hint')}</p>
</div>

<style>
.model-panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    width: 100%;
    max-width: 1320px;
    margin-inline: auto;
}

.insight-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
}
.insight-card { min-width: 0; }
.card-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3) var(--space-3);
}
.wide { grid-column: 1 / -1; }
@media (max-width: 1180px) { .insight-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 760px) { .insight-grid { grid-template-columns: minmax(0, 1fr); } }

.row { display: flex; gap: var(--space-2); align-items: center; }
.row .grow { flex: 1; }
.row .al-btn { height: 28px; font-size: var(--font-size-xs); flex: none; }
.caption { font-size: var(--font-size-2xs); color: var(--color-text-secondary); line-height: 1.5; }
.err { font-size: var(--font-size-xs); color: var(--color-danger); line-height: 1.5; }
.warn { font-size: var(--font-size-2xs); color: var(--color-warning, #e0a030); line-height: 1.4; }
.dim { color: var(--color-text-dim); font-weight: var(--font-weight-regular, 400); }
.ok { color: var(--color-success); }
.model-list {
    list-style: none;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
    gap: var(--space-2);
    align-items: start;
}
.model-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-2); align-items: center; padding: var(--space-2); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-0); }
.model-main { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
.model-name { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); }
.model-main .dim { font-size: var(--font-size-2xs); }
.model-actions { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-1); min-width: 92px; }
.model-actions .al-btn { height: 26px; font-size: var(--font-size-2xs); }
.al-btn.danger { color: var(--color-danger); }
.prog-label { font-size: var(--font-size-2xs); color: var(--color-text-secondary); font-variant-numeric: tabular-nums; text-align: right; }
.prog-track { height: 6px; border-radius: var(--radius-full); background: var(--color-surface-1); border: 1px solid var(--color-border); overflow: hidden; display: block; }
.prog-fill { display: block; height: 100%; width: 100%; background: var(--color-accent); transform: scaleX(0); transform-origin: left; transition: transform 180ms linear; }
.hint { max-width: 90ch; font-size: var(--font-size-2xs); color: var(--color-text-dim); line-height: var(--line-height-loose); }
.al-btn:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
