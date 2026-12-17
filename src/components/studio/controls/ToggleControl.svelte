<!-- src/components/studio/controls/ToggleControl.svelte -->
<script>
import { t } from '../../../stores/locale.svelte.js';
let { label = '', ariaLabel = '', value = false, hint = '', disabled = false, onchange = () => {} } = $props();

const uid = 'tg' + Math.random().toString(36).slice(2, 8);
function handleChange(e) { onchange(e.currentTarget.checked); }
</script>

<div class="tg-wrap" class:is-on={value} class:is-disabled={disabled}>
    {#if label}<label class="tg-label" for={uid}>{label}</label>{/if}
    {#if hint}<p class="tg-hint">{hint}</p>{/if}

    <div class="tg-row">
        <div class="tg-control">
            <input
                id={uid}
                class="tg-input"
                type="checkbox"
                role="switch"
                aria-label={ariaLabel || label || t('studio.control.toggle')}
                aria-checked={value}
                checked={value}
                {disabled}
                onchange={handleChange}
            />
            <span class="tg-track" aria-hidden="true"><span class="tg-thumb"></span></span>
        </div>

        <span class="tg-state">{value ? t('studio.control.on') : t('studio.control.off')}</span>
    </div>
</div>

<style>
.tg-wrap { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.tg-wrap.is-disabled { opacity: 0.45; }
.tg-label { cursor: pointer; font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.tg-hint { margin: 0; font-size: var(--font-size-xs); line-height: var(--line-height-base); color: var(--color-text-dim); }

.tg-row {
    display: flex;
    align-items: center;
    gap: 8px;
}

.tg-control {
    position: relative;
    width: 34px;
    height: 20px;
    flex-shrink: 0;
    border-radius: var(--radius-full);
}

.tg-input {
    appearance: none;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
    z-index: 2;
}
.tg-input:disabled { cursor: not-allowed; }
.tg-input:focus-visible + .tg-track { outline: 2px solid var(--color-accent); outline-offset: 3px; }
.tg-track { position: absolute; inset: 0; border: 1px solid var(--color-border-bright); border-radius: inherit; background: var(--color-surface-2); transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth); }
.is-on .tg-track { background: var(--color-accent-subtle); border-color: var(--color-accent-border); }
.tg-thumb { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--color-text-secondary); border: 0; box-shadow: 0 1px 3px rgba(0,0,0,0.40), inset 0 1px 0 rgba(255,255,255,0.20); transition: transform var(--duration-base) var(--ease-smooth), background var(--duration-fast) var(--ease-smooth); }
.is-on .tg-thumb { transform: translateX(14px); background: var(--color-accent); }
.tg-state { min-width: 22px; font-size: var(--font-size-xs); color: var(--color-text-dim); }
</style>
