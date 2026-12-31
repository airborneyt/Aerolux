// src/lib/aerolux/remember-settings-category.js
import { settings, saveSetting } from '../../stores/settings.svelte.js';

export function rememberSettingsCategory(node, options) {
    const { key, open = false } = options;
    node.open = settings.ui.expanded[key] ?? open;
    const onToggle = () => {
        if ((settings.ui.expanded[key] ?? open) !== node.open) {
            saveSetting('ui.expanded', { ...settings.ui.expanded, [key]: node.open });
        }
    };
    node.addEventListener('toggle', onToggle);
    return { destroy() { node.removeEventListener('toggle', onToggle); } };
}
