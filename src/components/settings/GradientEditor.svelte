<script>
import { t } from '../../stores/locale.svelte.js';

let { gradient, onchange } = $props();
const uid = $props.id();
function change(patch) { onchange({ ...gradient, ...patch }); }
function stopChange(index, patch) {
    change({ stops: gradient.stops.map((stop, i) => i === index ? { ...stop, ...patch } : stop) });
}
function addStop() {
    const last = gradient.stops.at(-1);
    change({ stops: [...gradient.stops, { ...last, position: 100 }] });
}
function moveStop(index, direction) {
    const stops = gradient.stops.map(stop => ({ ...stop }));
    const other = index + direction;
    if (other < 0 || other >= stops.length) return;
    const position = stops[index].position;
    stops[index].position = stops[other].position;
    stops[other].position = position;
    [stops[index], stops[other]] = [stops[other], stops[index]];
    change({ stops });
}
</script>

<div class="gradient-editor">
    <div class="al-setting-row">
        <label class="al-setting-label" for={uid + "-gradient-type"}>{t('gradient.type')}</label>
        <select id={uid + "-gradient-type"} class="al-select" value={gradient.type} onchange={e => change({ type: e.currentTarget.value })}>
            {#each ['linear', 'radial'] as type}
                <option value={type}>{t('gradient.' + type)}</option>
            {/each}
        </select>
    </div>
    <div class="al-setting-row">
        <label class="al-setting-label" for={uid + "-gradient-space"}>{t('gradient.space')}</label>
        <select id={uid + "-gradient-space"} class="al-select" value={gradient.space} onchange={e => change({ space: e.currentTarget.value })}>
            {#each ['srgb', 'hsl', 'oklab', 'oklch'] as space}
                <option value={space}>{space.toUpperCase()}</option>
            {/each}
        </select>
    </div>
    {#if ['hsl', 'oklch'].includes(gradient.space)}
        <div class="al-setting-row">
            <label class="al-setting-label" for={uid + "-gradient-hue"}>{t('gradient.hueDirection')}</label>
            <select id={uid + "-gradient-hue"} class="al-select" value={gradient.hueDirection || 'shorter'}
                onchange={e => change({ hueDirection: e.currentTarget.value })}>
                {#each ['shorter', 'longer', 'increasing', 'decreasing'] as direction}
                    <option value={direction}>{t('gradient.' + direction)}</option>
                {/each}
            </select>
        </div>
    {/if}
    {#if gradient.type !== 'radial'}
        <div class="al-setting-row">
            <label class="al-setting-label" for={uid + "-gradient-angle"}>{t('gradient.angle')}</label>
            <div class="range">
                <input id={uid + "-gradient-angle"} type="range" min="0" max="360" value={gradient.angle}
                    oninput={e => change({ angle: Number(e.currentTarget.value) })} />
                <span>{gradient.angle}°</span>
            </div>
        </div>
    {/if}
    {#each gradient.stops as stop, index}
        <fieldset class="stop">
            <legend>{t('gradient.stop')} {index + 1}</legend>
            <div class="al-setting-row">
                <label class="al-setting-label" for={uid + '-stop-colour-' + index}>{t('gradient.colour')}</label>
                <input id={uid + '-stop-colour-' + index} type="color" value={stop.colour}
                    oninput={e => stopChange(index, { colour: e.currentTarget.value })} />
            </div>
            <div class="al-setting-row">
                <label class="al-setting-label" for={uid + '-stop-position-' + index}>{t('gradient.position')}</label>
                <div class="range">
                    <input id={uid + '-stop-position-' + index} type="range" min="0" max="100" value={stop.position}
                        oninput={e => stopChange(index, { position: Number(e.currentTarget.value) })} />
                    <span>{stop.position}%</span>
                </div>
            </div>
            <div class="al-setting-row">
                <label class="al-setting-label" for={uid + '-stop-opacity-' + index}>{t('gradient.opacity')}</label>
                <div class="range">
                    <input id={uid + '-stop-opacity-' + index} type="range" min="0" max="100" value={stop.opacity}
                        oninput={e => stopChange(index, { opacity: Number(e.currentTarget.value) })} />
                    <span>{stop.opacity}%</span>
                </div>
            </div>
            <div class="actions">
                <button class="al-btn al-btn-ghost al-btn-sm" disabled={index === 0}
                    onclick={() => moveStop(index, -1)}>{t('gradient.previous')}</button>
                <button class="al-btn al-btn-ghost al-btn-sm" disabled={index === gradient.stops.length - 1}
                    onclick={() => moveStop(index, 1)}>{t('gradient.next')}</button>
                <button class="al-btn al-btn-ghost al-btn-sm" disabled={gradient.stops.length <= 2}
                    onclick={() => change({ stops: gradient.stops.filter((_, i) => i !== index) })}>{t('gradient.remove')}</button>
            </div>
        </fieldset>
    {/each}
    <button class="al-btn al-btn-sm add" disabled={gradient.stops.length >= 8} onclick={addStop}>{t('gradient.add')}</button>
</div>

<style>
.gradient-editor { display: grid; gap: var(--space-2); }
.al-setting-row { min-height: 48px; gap: var(--space-3); padding: var(--space-2) 0; flex-wrap: wrap; }
.al-select, .range { width: 180px; max-width: 100%; }
.range { display: flex; align-items: center; gap: var(--space-2); }
.range input { flex: 1; min-width: 0; }
.range span { min-width: 42px; text-align: end; font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.stop { min-width: 0; border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: var(--space-2) var(--space-3); }
legend { padding: 0 var(--space-1); font-size: var(--font-size-sm); font-weight: 600; }
input[type="color"] { width: 36px; height: 28px; padding: 2px; background: transparent; border: 1px solid var(--color-border); border-radius: var(--radius-sm); }
.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); padding-top: var(--space-2); }
.add { justify-self: start; }
</style>
