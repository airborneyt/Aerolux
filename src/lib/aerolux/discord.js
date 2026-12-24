// src/lib/aerolux/discord.js

import {
  start,
  stop,
  clearActivity,
  setActivity
} from 'tauri-plugin-drpc';
import { Activity, Assets, Timestamps } from 'tauri-plugin-drpc/activity';

import { settings, saveSetting } from '../../stores/settings.svelte.js';

const CLIENT_ID = '1509091230972121098';


let running = false;
let currentContext = 'home';
let currentActivity = null;
const sessionStartedAt = Math.floor(Date.now() / 1000);



export const DISCORD_CONTEXTS = {
  home: {
    details: 'Exploring Aerolux',
    state: 'Light Effect Studio'
  },

  velocity: {
    details: 'Painting with colours',
    state: 'Velocity'
  },

  kinetic: {
    details: 'Crafting light effects',
    state: 'Kinetic'
  },

  settings: {
    details: 'Configuring Aerolux',
    state: 'Settings'
  },

  ambience: {
    details: 'Lost in the atmosphere',
    state: 'Ambience'
  },

  docs: {
    details: 'Reading the documentation',
    state: 'Library'
  }
};

function buildActivity(overrides = {}) {
  const activity = new Activity()
    .setDetails(overrides.details ?? 'Exploring Aerolux')
    .setState(overrides.state ?? 'Light Effect Studio')
    .setTimestamps(new Timestamps(sessionStartedAt));

  const assets = new Assets();
  if (overrides.assets?.large_image) assets.setLargeImage(overrides.assets.large_image);
  if (overrides.assets?.large_text) assets.setLargeText(overrides.assets.large_text);
  if (overrides.assets?.small_image) assets.setSmallImage(overrides.assets.small_image);
  if (overrides.assets?.small_text) assets.setSmallText(overrides.assets.small_text);
  if (overrides.assets) activity.setAssets(assets);

  return activity;
}

async function publishActivity() {
  if (!running) {
    return;
  }
  const context = DISCORD_CONTEXTS[currentContext] ?? {};
  const activity = buildActivity({
    ...context,
    ...(currentActivity ?? {})
  });
  try {
    await setActivity(activity);
  } catch (error) {
    console.error('[Discord] Failed to publish activity:', error);
  }
}


export async function initialiseDiscordActivity(enabled) {
  if (!enabled) {
    return;
  }

  await enableDiscordActivity();
}

export async function enableDiscordActivity() {
  if (running) {
    await publishActivity();
    return;
  }

  try {
    await start(CLIENT_ID);
    running = true;
    await publishActivity();
  } catch (error) {
    running = false;
    console.error(
      '[Discord] Failed to start Rich Presence:',
      error
    );
  }
}

export async function disableDiscordActivity() {
  if (!running) {
    return;
  }
  try {
    await clearActivity();
  } catch (error) {
    console.error(
      '[Discord] Failed to clear activity:',
      error
    );
  }
  try {
    await stop();
  } catch (error) {
    console.error(
      '[Discord] Failed to stop DRPC:',
      error
    );
  }
  running = false;
  currentActivity = null;
}


export async function setDiscordActivityEnabled(enabled) {
  settings.activity.enabled = enabled;
  try {
    await saveSetting(
      'activity.enabled',
      enabled
    );
  } catch (error) {
    console.error(
      '[Discord] Failed to save activity setting:',
      error
    );
  }
  if (enabled) {
    await enableDiscordActivity();
  } else {
    await disableDiscordActivity();
  }
}


export async function setDiscordContext(
  context,
  overrides = {}
) {
  if (!(context in DISCORD_CONTEXTS)) {
    console.warn(
      `[Discord] Unknown context: ${context}`
    );
    return;
  }
  currentContext = context;
  currentActivity = {
    ...overrides
  };
  await publishActivity();
}


export async function updateDiscordActivity(overrides = {}) {
  currentActivity = {
    ...currentActivity,
    ...overrides
  };

  await publishActivity();
}

export async function resetDiscordActivity() {
  currentActivity = null;

  await publishActivity();
}

export function isDiscordActivityRunning() {
  return running;
}


export async function shutdownDiscordActivity() {
  if (!running) {
    return;
  }
  try {
    await clearActivity();
  } catch (error) {
    console.error(
      '[Discord] Failed to clear activity during shutdown:',
      error
    );
  }
  try {
    await stop();
  } catch (error) {
    console.error(
      '[Discord] Failed to stop DRPC during shutdown:',
      error
    );
  }
  running = false;
  currentActivity = null;
}