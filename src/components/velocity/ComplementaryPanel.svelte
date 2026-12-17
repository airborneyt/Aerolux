<!-- src/components/velocity/ComplementaryPanel.svelte -->
<script>
import { editor, gradResult } from '../../stores/velocity.svelte.js';
import { pushUndo } from '../../stores/velocityActions.svelte.js';
import { buildGradient } from '../../lib/aerolux/velocity/gradient.js';
import { toHex, rgbToLab } from '../../lib/aerolux/velocity/palette.js';
import {
    ASSOCIATIONS, ROLES, analyseGradient, describeProfile, buildCandidates, fitAssociation,
} from '../../lib/aerolux/velocity/complementary.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { t } from '../../stores/locale.svelte.js';

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const assocLabel = id => t(`velocity.compAssoc${cap(id)}`);
const assocDesc = id => t(`velocity.compAssoc${cap(id)}Desc`);
const roleLabel = id => t(`velocity.compRole${cap(id)}`);
const TAG_KEYS = {
    'Neutral': 'velocity.compTagNeutral', 'Warm': 'velocity.compTagWarm', 'Cool': 'velocity.compTagCool', 'Mixed': 'velocity.compTagMixed',
    'neutral': 'velocity.compCharNeutral', 'monochrome': 'velocity.compCharMonochrome', 'analogous': 'velocity.compCharAnalogous',
    'diverging': 'velocity.compCharDiverging', 'spectral': 'velocity.compCharSpectral',
    'dark → light': 'velocity.compLightDarkToLight', 'light → dark': 'velocity.compLightLightToDark', 'steady lightness': 'velocity.compLightSteady',
    'vivid': 'velocity.compTagVivid', 'muted': 'velocity.compTagMuted', 'balanced': 'velocity.compTagBalanced',
};
function tagLabel(tag) {
    const m = /^(\d+)° span$/.exec(tag);
    if (m) return t('velocity.compSpan', { degrees: m[1] });
    const key = TAG_KEYS[tag];
    return key ? t(key) : tag;
}

const NO_TINT = { ci: null, str: 0, fade: null };
const NO_ENV  = { shape: 'none', attack: 0.2, release: 0.2, floor: 0.0 };

let role = $state('balanced');
let offset = $state(0);

const labs = $derived(editor.paletteLabCache ?? editor.palette.map(c => rgbToLab(c.r, c.g, c.b)));
const cands = $derived(buildCandidates(editor.palette, labs));
const profile = $derived(analyseGradient(gradResult(), editor.palette));
const tags = $derived(describeProfile(profile));
const maxOffset = $derived(Math.max(0, profile.samples.length - 1));

// one stop per step, linear + rgb: the preview is exactly what Load produces
const variants = $derived(
    ASSOCIATIONS.map(assoc => {
        const fit = fitAssociation(assoc, profile, cands, { offset: Math.min(offset, maxOffset), role });
        const result = buildGradient(
            fit.stops, editor.palette, 'rgb', 'linear', profile.samples.length,
            NO_TINT, NO_ENV, editor.antiRepeat, 0, editor.hslDir, labs
        );
        return { assoc, fit, result };
    })
);

function load(v) {
    pushUndo();
    editor.stops = v.fit.stops.map((s, i) => ({ id: editor.nextId + i, pos: s.pos, ci: s.ci }));
    editor.nextId += v.fit.stops.length;
    editor.selStop = editor.stops[0].id;
    editor.steps = v.fit.stops.length;
    editor.algorithm = 'rgb';
    editor.easing = 'linear';
    editor.tint = { ...NO_TINT };
    editor.envelope = { ...NO_ENV };
    editor.hueShift = 0;
    showToast(t('toasts.velocity.loadedAssoc', { name: assocLabel(v.assoc.id) }), 'success', 1500);
}

function barColour(velocity) {
    const c = editor.palette[velocity] ?? editor.palette[0];
    return toHex(c.r, c.g, c.b);
}
</script>

<div class="al-card">
    <div class="al-card-header">
        <h3 class="al-card-title">{t('velocity.complementaryTitle')}</h3>
    </div>
    <div class="cmp-tags">
        {#each tags as tg}<span class="al-chip">{tagLabel(tg)}</span>{/each}
    </div>

    <div class="cmp-controls">
        <div class="al-pill-group" style="margin:0">
            {#each ROLES as r}
                <button class="al-pill {role === r.id ? 'active' : ''}" onclick={() => role = r.id}>{roleLabel(r.id)}</button>
            {/each}
        </div>
        <label class="cmp-offset" title={t('velocity.phaseOffsetTitle')}>
            <span class="al-dim" style="font-size:10px">{t('velocity.phaseOffset')}</span>
            <input type="number" class="al-num-input" min="0" max={maxOffset} bind:value={offset} />
        </label>
    </div>

    <div class="cmp-grid">
        {#each variants as v (v.assoc.id)}
            <div class="al-ai-card">
                <div class="al-ai-bar">
                    {#each v.result as { velocity }}
                        <div style="background:{barColour(velocity)}"></div>
                    {/each}
                </div>
                <div class="al-ai-name">{assocLabel(v.assoc.id)}</div>
                <div class="al-ai-desc">{assocDesc(v.assoc.id)}</div>
                <div class="cmp-stats">
                    {#if v.fit.hueErr != null}<span class="al-mono">±{Math.round(v.fit.hueErr)}°</span>{/if}
                    <span class="al-mono">ΔE {Math.round(v.fit.minSep)}</span>
                </div>
                <div class="al-ai-btns">
                    <button class="al-btn al-btn-sm al-btn-blue" onclick={() => load(v)}>{t('velocity.load')}</button>
                </div>
            </div>
        {/each}
    </div>
</div>

<style>
.cmp-tags { display:flex; flex-wrap:wrap; gap:var(--space-1); margin-bottom:var(--space-3); }
.cmp-controls { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3); margin-bottom:var(--space-3); flex-wrap:wrap; }
.cmp-offset { display:flex; align-items:center; gap:var(--space-2); }
.cmp-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:var(--space-2); }
.cmp-grid :global(.al-ai-card) { margin-bottom:0; }
.cmp-stats { display:flex; gap:var(--space-3); padding:0 var(--space-3) var(--space-2); color:var(--color-text-dim); }
</style>