import './app.css';
import { mount } from 'svelte';
import { loadSettings } from './stores/settings.svelte.js';
import { applyTheme } from './stores/theme.svelte.js';
import { applyMotion } from './stores/motion.svelte.js';
import { initLocale } from './stores/locale.svelte.js';
import { attachRemoteWindow } from './stores/airbot/airbotWindow.svelte.js';
import { initAirbotServer } from './stores/airbot/airbotServer.svelte.js';
import AirbotWindow from './components/airbot/AirbotWindow.svelte';

document.documentElement.classList.add('airbot-window');
initAirbotServer();
document.documentElement.style.background = 'transparent';
document.body.style.background = 'transparent';

await loadSettings();
applyTheme();
applyMotion();
await initLocale();
const controller = attachRemoteWindow();
controller.refreshRuntime?.({ recheck: false }).catch(() => {});
mount(AirbotWindow, { target: document.getElementById('app') });