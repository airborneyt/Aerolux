<!-- src/components/pages/HomePage.svelte -->
<script>
  import { onMount } from 'svelte';
  import { getLatestImpressionsMonth } from '../../lib/aerolux/impressions/index.js';
  import { presentImpressions } from '../../lib/aerolux/impressions/presentation.svelte.js';
  import { formatDate } from '../../stores/locale.svelte.js';
  import { setDiscordContext } from '../../lib/aerolux/discord';
  import NewProjectModal from '../modals/NewProjectModal.svelte';
  import EditorialRecents from '../home/EditorialRecents.svelte';
  import FieldNote from '../home/FieldNote.svelte';
  import AeroluxWordmark from '../shared/AeroluxWordmark.svelte';
  import AeroluxLoader from '../shared/AeroluxLoader.svelte';
  import { router, clearIntent } from '../../stores/router.svelte.js';
  import { projects, openProject, loadRecentProject } from '../../stores/projects.svelte.js';
  import { startNewProject } from '../../lib/aerolux/menu.svelte.js';
  import { settings } from '../../stores/settings.svelte.js';
  import { getResolvedMode, getResolvedAccentH } from '../../stores/theme.svelte.js';
  import { hapticMajorAction } from '../../lib/aerolux/haptics';
  import { loadProjectEnvironment } from '../../lib/aerolux/home/ambient/projectAdapter.js';
  import { t } from '../../stores/locale.svelte.js';
  import { showToast } from '../../lib/aerolux/toast.js';

  let { onNewProject, onOpenProject, onOpenRecent } = $props();

  let latestImpressions = $state(null);
  onMount(() => {
    let mounted = true;
    getLatestImpressionsMonth().then(s => { if (mounted) latestImpressions = s; }).catch(() => {});
    return () => { mounted = false; };
  });
  let newProjectModalOpen = $state(false);
  let rootEl = $state(null);
  let engine = null;
  let engineState = $state('fallback');
  let previewProject = $state(null);
  let previewName = $state('');
  let previewPath = $state(null);
  let openingProject = $state(null);
  let previewSeq = 0;
  let previewTimer = 0;
  let previewClearTimer = 0;

  let windowTransparent = $derived(settings.theme.transparency !== false);

  const eggIndex = Math.floor(Math.random() * 9);

  const KONAMI = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
  let konamiIndex = 0;
  let showEgg = $state(false);
  let eggTimer = 0;

  const taglineIndex = Math.floor(Math.random() * 67);

  function syncTheme() {
    engine?.setTheme({
      light: getResolvedMode() === 'light',
      accentH: getResolvedAccentH(),
    });
  }

  function clearPreviewTimers() {
    clearTimeout(previewTimer);
    clearTimeout(previewClearTimer);
  }

  function resetPreview() {
    clearPreviewTimers();
    previewSeq++;
    previewPath = null;
    previewName = '';
    previewProject = null;
    engine?.setProject(null);
  }

  function restingRecent() {
    return [...projects.recents].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0);
    })[0] ?? null;
  }

  function scheduleRestingPreview() {
    clearTimeout(previewClearTimer);
    previewClearTimer = window.setTimeout(() => {
      const resting = restingRecent();
      if (resting) previewRecent(resting);
      else resetPreview();
    }, 140);
  }

  function previewRecent(recent) {
    if (!recent) {
      scheduleRestingPreview();
      return;
    }
    clearPreviewTimers();
    if (previewPath === recent.path) return;
    previewPath = recent.path;
    previewName = recent.name;
    previewProject = null;
    const seq = ++previewSeq;

    previewTimer = window.setTimeout(async () => {
      const env = await loadProjectEnvironment(recent.path);
      if (seq !== previewSeq || previewPath !== recent.path) return;
      if (env) {
        previewProject = env;
        previewName = env.name;
        engine?.setProject(env);
      } else {
        previewName = '';
        previewProject = null;
        engine?.setProject(null);
      }
    }, 160);
  }

  async function handleOpenRecent(recent) {
    if (openingProject) return;
    hapticMajorAction();
    resetPreview();
    openingProject = recent;
    let opened = false;
    try {
      engine?.beginOpenTransition?.();
      opened = await loadRecentProject(recent.path);
    } catch (err) {
      showToast(err?.message ?? String(err), 'error', 5000);
    } finally {
      if (!opened) {
        openingProject = null;
        engine?.setProject(null);
      }
    }
  }

  function handleNewProject() {
    hapticMajorAction();
    const defaultEditor = settings.constants?.defaultEditor;
    if (defaultEditor === 'velocity' || defaultEditor === 'kinetic') {
      startNewProject(defaultEditor);
      return;
    }
    newProjectModalOpen = true;
  }

  function handleOpenProject() {
    hapticMajorAction();
    openProject();
  }

  onMount(() => {
    setDiscordContext('home');

    const handler = (e) => {
      if (e.key === KONAMI[konamiIndex]) {
        konamiIndex++;
        if (konamiIndex === KONAMI.length) {
          showEgg = true;
          konamiIndex = 0;
          clearTimeout(eggTimer);
          eggTimer = window.setTimeout(() => showEgg = false, 4200);
        }
      } else {
        konamiIndex = 0;
      }
    };
    window.addEventListener('keydown', handler);

    const themeObserver = new MutationObserver(syncTheme);
    themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const media = window.matchMedia?.('(prefers-color-scheme: light)');
    const onScheme = () => syncTheme();
    media?.addEventListener?.('change', onScheme);

    return () => {
      clearTimeout(eggTimer);
      clearPreviewTimers();
      window.removeEventListener('keydown', handler);;
      themeObserver.disconnect();
      media?.removeEventListener?.('change', onScheme);
      engine?.destroy();
      engine = null;
    };
  });

  $effect(() => {
    settings.theme.mode;
    settings.theme.accentH;
    settings.theme.transparency;
    settings.motion.tier;
    if (!engine) return;
    syncTheme();
    engine.setWindowTransparency(settings.theme.transparency !== false);
    engine.setMotionTier(settings.motion.tier);
  });

  $effect(() => {
    projects.recents.length;
    openingProject;
    previewPath;
    if (openingProject || previewPath) return;
    const resting = restingRecent();
    if (resting) previewRecent(resting);
  });

  $effect(() => {
    const env = previewProject;
    if (engineState === 'ready' && env && engine) engine.setProject(env);
  });

  $effect(() => {
    if (router.intent === 'newProject') {
      newProjectModalOpen = true;
      clearIntent();
    } else if (router.intent === 'openProject') {
      openProject();
      clearIntent();
    }
  });
</script>

<div class="ed-root" class:window-transparent={windowTransparent} bind:this={rootEl}>
  <div class="ed-fallback" class:ed-fallback-ready={engineState === 'ready'} aria-hidden="true"></div>

  <div class="ed-wrap">
    <header class="ed-masthead">
      <p class="ed-motto">{t('home.motto')}</p>
      <p class="ed-masthead-meta">
      </p>
    </header>
    <div class="ed-rule" aria-hidden="true"></div>

    <div class="ed-main">
      <div class="ed-left">
        <section class="ed-hero">
          <div class="ed-hero-top">
            <h1 class="ed-wordmark-hero"><AeroluxWordmark /></h1>
            <p class="ed-tagline">{t(`home.tagline${taglineIndex}`)}</p>
            <p class="ed-lede">
              {t('home.lede')}
            </p>
          </div>
        </section>

        <div class="ed-actions">
          <button class="al-btn al-btn-primary ed-action-primary" onclick={handleNewProject}>
            <span class="ed-action-title">{t('home.newProjectTitle')} <span class="ed-action-arrow" aria-hidden="true">↗</span></span>
            <span class="ed-action-sub">{t('home.newProjectSub')}</span>
          </button>
          <button class="al-btn ed-action-secondary" onclick={handleOpenProject}>
            <span class="ed-action-title">{t('home.openProjectTitle')} <span class="ed-action-arrow" aria-hidden="true">↗</span></span>
            <span class="ed-action-sub">{t('home.openProjectSub')}</span>
          </button>
        </div>

        <aside class="ed-index" aria-label={t('home.recentsAria')}>
          <EditorialRecents
            onOpenRecent={handleOpenRecent}
            onPreviewProject={previewRecent}
            {previewProject}
            {previewPath}
          />
        </aside>
      </div>

      <div class="ed-right">
        <FieldNote />
      </div>
    </div>

    <footer class="ed-foot">
      <span>{t('home.footerCredit')}</span>
      {#if latestImpressions}
        <button class="al-btn al-btn-sm" onclick={() => presentImpressions(latestImpressions)}>
          {t('impressions.openMonth', { month: formatDate(new Date(latestImpressions.year, latestImpressions.month - 1, 1), { month: 'long', year: 'numeric' }) })}
        </button>
      {/if}
    </footer>
  </div>

  {#if showEgg}
    <div class="ed-egg" role="status">
      <img src="/images/airborneyt.svg" alt="" width="26" height="26" />
      <span>{t(`home.egg${eggIndex}`)}</span>
    </div>
  {/if}

  <NewProjectModal bind:open={newProjectModalOpen} />
  <AeroluxLoader
    open={!!openingProject}
    label={openingProject ? t('home.openingProjectNamed', { name: openingProject.name }) : t('home.openingProject')}
  />
</div>

<style>
  .ed-root {
    --ed-rule-strong: color-mix(in srgb, var(--color-text) 62%, transparent);
    --ed-rule-weak: var(--color-border);

    position: relative;
    height: 100dvh;
    min-height: 100vh;
    overflow: hidden;
    isolation: isolate;
    background: var(--color-bg-solid);
    color: var(--color-text);
  }

  .ed-fallback {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    background: linear-gradient(
      160deg,
      color-mix(in srgb, var(--color-bg-solid) 96%, var(--color-accent)) 0%,
      var(--color-bg-solid) 60%,
      color-mix(in srgb, var(--color-bg-solid) 96%, var(--color-text)) 100%
    );
    transition: opacity 900ms var(--ease-smooth);
  }
  .ed-fallback.ed-fallback-ready {
    opacity: 0;
    pointer-events: none;
  }
  :global(body.no-transparency) .ed-fallback {
    background: var(--color-bg-solid);
  }

  .ed-root.window-transparent {
    background: transparent;
  }
  .ed-root.window-transparent .ed-fallback {
    background: transparent;
  }
  .ed-root.window-transparent .ed-hero-top {
    text-shadow: 0 1px 18px color-mix(in srgb, var(--color-bg-solid) 55%, transparent);
  }
  .ed-root.window-transparent .ed-index,
  .ed-root.window-transparent .ed-masthead,
  .ed-root.window-transparent .ed-foot {
    text-shadow: 0 1px 14px color-mix(in srgb, var(--color-bg-solid) 60%, transparent);
  }

  .ed-wrap {
    position: relative;
    z-index: 2;
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: clamp(20px, 2.6vw, 40px) clamp(24px, 3.4vw, 56px) clamp(16px, 2vh, 26px);
  }

  .ed-masthead { animation: ed-enter 260ms var(--ease-out) 20ms both; }
  .ed-rule {
    transform-origin: left center;
    animation: ed-rule-in 460ms var(--ease-out) 50ms both;
  }
  @keyframes ed-rule-in {
    from { opacity: 0; transform: scaleX(0); }
    to { opacity: 1; transform: scaleX(1); }
  }
  .ed-hero-top { animation: ed-enter 280ms var(--ease-out) 80ms both; }
  .ed-actions { animation: ed-enter 280ms var(--ease-out) 140ms both; }
  .ed-index { animation: ed-enter 300ms var(--ease-out) 110ms both; }
  .ed-foot { animation: ed-enter 260ms var(--ease-out) 180ms both; }

  .ed-masthead {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 20px;
  }
  .ed-motto {
    margin: 0;
    max-width: 44ch;
    font-family: 'Syne', monospace;
    font-size: 11px;
    font-weight: var(--font-weight-medium);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    line-height: 1.5;
    color: var(--color-text-secondary);
  }
  .ed-masthead-meta {
    margin: 0;
    display: inline-flex;
    align-items: baseline;
    gap: 10px;
    flex-shrink: 0;
  }
  .ed-version {
    font-family: 'Syne', monospace;
    font-size: 10px;
    letter-spacing: 0.10em;
    text-transform: uppercase;
    color: var(--color-text-dim);
    white-space: nowrap;
  }
  .ed-meta-sep { color: var(--color-text-dim); }
  .ed-status {
    display: inline-flex;
    align-items: baseline;
    gap: 8px;
    font-family: 'Syne', monospace;
    font-size: 10px;
    letter-spacing: 0.10em;
    text-transform: uppercase;
    color: var(--color-text-dim);
    white-space: nowrap;
  }
  .ed-status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-text-dim);
    flex-shrink: 0;
    transform: translateY(-1px);
  }
  .ed-status-dot.is-live { background: var(--color-accent); }
  .ed-rule {
    height: 5px;
    margin-top: 12px;
    border-top: 2.5px solid var(--ed-rule-strong);
    border-bottom: 1px solid var(--ed-rule-weak);
  }

  .ed-main {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1.02fr) minmax(430px, 0.98fr);
    gap: clamp(36px, 5vw, 84px);
    padding-top: clamp(20px, 3.4vh, 40px);
  }
  .ed-left {
    display: flex;
    flex-direction: column;
    gap: 26px;
    min-width: 0;
    min-height: 0;
  }
  .ed-right {
    display: flex;
    align-items: center;
    min-width: 0;
    min-height: 0;
  }
  .ed-right > :global(*) { width: 100%; }
  .ed-hero {
    min-width: 0;
    padding-block: clamp(2px, 1vh, 12px);
  }
  .ed-tagline {
    margin: 16px 0 0;
    font-family: 'Syne', monospace;
    font-size: 13px;
    font-weight: var(--font-weight-medium);
    letter-spacing: 0.04em;
    line-height: 1.45;
    color: var(--color-text-secondary);
    max-width: 42ch;
  }
  .ed-wordmark-hero {
    margin: 0;
    width: clamp(360px, 44vw, 680px);
    max-width: 100%;
    line-height: 0;
    color: var(--color-text);
  }
  .ed-lede {
    max-width: 46ch;
    margin-top: 24px;
    color: var(--color-text-secondary);
    font-size: clamp(13px, 1.05vw, 16px);
    line-height: 1.7;
  }

  .ed-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px 16px;
  }
  .ed-action-primary,
  .ed-action-secondary {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    height: auto;
    min-height: 58px;
    padding: 12px 26px;
    gap: 3px;
    border-radius: var(--radius-md);
    white-space: normal;
    text-align: left;
  }
  .ed-action-primary:focus-visible,
  .ed-action-secondary:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 3px;
  }
  @media (hover: hover) and (pointer: fine) {
    .ed-action-primary:hover,
    .ed-action-secondary:hover { transform: translateY(-1px); }
    .ed-action-primary:hover .ed-action-arrow,
    .ed-action-secondary:hover .ed-action-arrow { transform: translate(2px, -2px); }
  }

  .ed-action-title {
    font-size: 17px;
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.015em;
    line-height: 1.15;
    white-space: nowrap;
  }
  .ed-action-arrow {
    display: inline-block;
    font-size: 0.78em;
    margin-left: 2px;
    transition: transform var(--duration-fast) var(--ease-smooth);
  }
  .ed-action-sub {
    font-size: var(--font-size-2xs);
    font-weight: var(--font-weight-regular);
    color: var(--color-text-dim);
    letter-spacing: 0.01em;
  }
  .ed-action-primary .ed-action-sub {
    color: color-mix(in srgb, var(--color-accent-text) 72%, transparent);
  }

  .ed-index {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
  }


  .ed-foot {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin-top: clamp(14px, 2.2vh, 24px);
    padding-top: 12px;
    border-top: 1px solid var(--ed-rule-weak);
    font-family: 'Syne', monospace;
    font-size: 10px;
    letter-spacing: 0.06em;
    color: var(--color-text-dim);
  }

  .ed-egg {
    position: fixed;
    left: clamp(72px, 8vw, 120px);
    bottom: 42px;
    z-index: 40;
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: min(440px, 62vw);
    padding: 10px 14px;
    border: 1px solid var(--color-success-border);
    border-radius: var(--radius-lg);
    background: var(--color-glass-modal);
    box-shadow: var(--shadow-modal);
    color: var(--color-success);
    font-size: var(--font-size-sm);
    animation: ed-enter 260ms var(--ease-out) both;
  }
  .ed-egg img { opacity: 0.86; flex-shrink: 0; }

  @keyframes ed-enter {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes ed-enter-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  /* reduced motion level */
  :global(body.motion-reduced) .ed-masthead,
  :global(body.motion-reduced) .ed-rule,
  :global(body.motion-reduced) .ed-hero-top,
  :global(body.motion-reduced) .ed-actions,
  :global(body.motion-reduced) .ed-index,
  :global(body.motion-reduced) .ed-foot,
  :global(body.motion-reduced) .ed-egg {
    animation-name: ed-enter-fade;
    animation-duration: 200ms;
    animation-delay: 0ms;
  }
  :global(body.motion-reduced) .ed-action-primary:hover,
  :global(body.motion-reduced) .ed-action-secondary:hover,
  :global(body.motion-none) .ed-action-primary:hover,
  :global(body.motion-none) .ed-action-secondary:hover { transform: none; }
  :global(body.motion-reduced) .ed-action-primary:hover .ed-action-arrow,
  :global(body.motion-reduced) .ed-action-secondary:hover .ed-action-arrow,
  :global(body.motion-none) .ed-action-primary:hover .ed-action-arrow,
  :global(body.motion-none) .ed-action-secondary:hover .ed-action-arrow { transform: none; }
  :global(body.motion-none) .ed-masthead,
  :global(body.motion-none) .ed-rule,
  :global(body.motion-none) .ed-hero-top,
  :global(body.motion-none) .ed-actions,
  :global(body.motion-none) .ed-index,
  :global(body.motion-none) .ed-foot,
  :global(body.motion-none) .ed-egg { animation: none; }
  @media (prefers-reduced-motion: reduce) {
    .ed-masthead, .ed-rule, .ed-hero-top, .ed-actions,
    .ed-index, .ed-foot, .ed-egg { animation: none; }
    .ed-action-primary:hover,
    .ed-action-secondary:hover { transform: none; }
    .ed-action-primary:hover .ed-action-arrow,
    .ed-action-secondary:hover .ed-action-arrow { transform: none; }
    .ed-action-arrow { transition: none; }
    .ed-fallback { transition: none; }
  }

  @media (max-width: 1120px) {
    .ed-root { height: auto; min-height: 100dvh; overflow: visible; }
    .ed-wrap { height: auto; }
    .ed-main { grid-template-columns: 1fr; align-content: start; }
    .ed-index { min-height: 420px; flex: none; }
    .ed-right { align-items: flex-start; }
  }

  @media (max-width: 720px) {
    .ed-wordmark-hero { width: clamp(280px, 78vw, 440px); }
    .ed-actions { width: 100%; }
    .ed-action-primary { flex: 1; }
    .ed-version { display: none; }
    .ed-motto { max-width: 30ch; }
  }
</style>
