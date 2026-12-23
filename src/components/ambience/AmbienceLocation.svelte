<!-- src/components/ambience/AmbienceLocation.svelte -->
<script>
import {
    formatLatitude, formatLongitude, parseAxis, parseCoordinates,
} from '../../lib/aerolux/ambience/ambienceLocation.js';
import { t } from '../../stores/locale.svelte.js';

let { latitude = 0, longitude = 0, onchange = () => {} } = $props();

let latDraft = $state('');
let lonDraft = $state('');
let pasteDraft = $state('');
let latError = $state(null);
let lonError = $state(null);
let pasteError = $state(null);

function errorText(error) {
    return error ? t(error.key, error.params) : '';
}
function formatHint(formatted) {
    return t(formatted.key, formatted.params);
}

$effect(() => { latDraft = Number(latitude).toFixed(4); latError = null; });
$effect(() => { lonDraft = Number(longitude).toFixed(4); lonError = null; });

const latHint = $derived.by(() => {
    const parsed = parseAxis(latDraft, 'lat');
    return parsed.ok ? formatHint(formatLatitude(parsed.value)) : '';
});
const lonHint = $derived.by(() => {
    const parsed = parseAxis(lonDraft, 'lon');
    return parsed.ok ? formatHint(formatLongitude(parsed.value)) : '';
});

function commitLatitude() {
    const parsed = parseAxis(latDraft, 'lat');
    if (!parsed.ok) { latError = parsed.error; return; }
    latError = null;
    if (parsed.value !== latitude) onchange(parsed.value, longitude);
}

function commitLongitude() {
    const parsed = parseAxis(lonDraft, 'lon');
    if (!parsed.ok) { lonError = parsed.error; return; }
    lonError = null;
    if (parsed.value !== longitude) onchange(latitude, parsed.value);
}

function commitPaste() {
    if (!pasteDraft.trim()) return;
    const parsed = parseCoordinates(pasteDraft);
    if (!parsed.ok) { pasteError = parsed.error; return; }
    pasteError = null;
    pasteDraft = '';
    onchange(parsed.lat, parsed.lon);
}

function onPairPaste(e) {
    const text = e.clipboardData?.getData('text') ?? '';
    const parsed = parseCoordinates(text);
    if (!parsed.ok) return;
    e.preventDefault();
    latDraft = parsed.lat.toFixed(4);
    lonDraft = parsed.lon.toFixed(4);
    latError = null;
    lonError = null;
    pasteError = null;
    onchange(parsed.lat, parsed.lon);
}

function onFieldKey(e, commit, revert) {
    if (e.key === 'Enter') { e.preventDefault(); commit(); e.currentTarget.blur(); }
    if (e.key === 'Escape') { revert(); e.currentTarget.blur(); }
}
</script>

<div class="loc">
    <div class="fields" aria-live="polite">
        <div class="field">
            <label class="field-label" for="loc-lat">{t('ambience.location.latitude')}</label>
            <input
                id="loc-lat"
                type="text"
                inputmode="decimal"
                class="al-input loc-input {latError ? 'invalid' : ''}"
                bind:value={latDraft}
                onpaste={onPairPaste}
                onblur={commitLatitude}
                onkeydown={e => onFieldKey(e, commitLatitude, () => { latDraft = Number(latitude).toFixed(4); latError = null; })}
                aria-invalid={!!latError}
                aria-describedby="loc-lat-hint"
            />
            <span class="field-hint" id="loc-lat-hint">{errorText(latError) || latHint}</span>
        </div>

        <div class="field">
            <label class="field-label" for="loc-lon">{t('ambience.location.longitude')}</label>
            <input
                id="loc-lon"
                type="text"
                inputmode="decimal"
                class="al-input loc-input {lonError ? 'invalid' : ''}"
                bind:value={lonDraft}
                onpaste={onPairPaste}
                onblur={commitLongitude}
                onkeydown={e => onFieldKey(e, commitLongitude, () => { lonDraft = Number(longitude).toFixed(4); lonError = null; })}
                aria-invalid={!!lonError}
                aria-describedby="loc-lon-hint"
            />
            <span class="field-hint" id="loc-lon-hint">{errorText(lonError) || lonHint}</span>
        </div>
    </div>

    <p class="note">{t('ambience.location.note')}</p>

    <details class="paste">
        <summary>{t('ambience.location.pastePair')}</summary>
        <div class="paste-row">
            <label class="sr-only" for="loc-paste">{t('ambience.location.pasteLabel')}</label>
            <input
                id="loc-paste"
                type="text"
                class="al-input"
                placeholder={t('ambience.location.pastePlaceholder')}
                bind:value={pasteDraft}
                onkeydown={e => { if (e.key === 'Enter') { e.preventDefault(); commitPaste(); } }}
                aria-invalid={!!pasteError}
                aria-describedby="loc-paste-error"
            />
            <button class="al-btn al-btn-sm" onclick={commitPaste} disabled={!pasteDraft.trim()}>{t('common.apply')}</button>
        </div>
        {#if pasteError}<span class="field-error" id="loc-paste-error" role="alert">{errorText(pasteError)}</span>{/if}
    </details>
</div>

<style>
.loc { display: flex; flex-direction: column; gap: var(--space-3); }

.fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
}
.field { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; }
.field-label { font-size: var(--font-size-sm); font-weight: var(--font-weight-medium); color: var(--color-text-secondary); }
.field-hint { font-family: 'Syne', monospace; font-size: var(--font-size-xs); color: var(--color-text-secondary); min-height: 1em; }
.field-error { font-size: var(--font-size-xs); color: var(--color-danger); }
.invalid { border-color: var(--color-danger-border) !important; }

.note { font-size: var(--font-size-xs); color: var(--color-text-secondary); }

.paste summary {
    font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
    cursor: pointer;
    list-style: none;
    width: fit-content;
    border-radius: var(--radius-xs);
}
.paste summary::-webkit-details-marker { display: none; }
.paste summary:hover { color: var(--color-text); }
.paste-row { display: flex; gap: var(--space-2); margin-top: var(--space-2); }
.paste-row .al-input { flex: 1; min-width: 0; }
.paste-row .al-btn { height: 30px; border-radius: var(--radius-md); font-size: var(--font-size-sm); }

.paste summary:focus-visible, .al-input:focus-visible, .al-btn:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}

.sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
</style>
