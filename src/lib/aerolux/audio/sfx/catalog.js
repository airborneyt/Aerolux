// src/lib/aerolux/audio/sfx/catalog.js

import { defineSounds } from './definitions.js';

defineSounds([
    {
        id: 'aerolux',
        source: '/sounds/aerolux.wav',
        priority: 100,
    },
    {
        id: 'trollsound',
        source: '/sounds/sfx/wrong-answer-buzzer.mp3',
        baseVolume: 0.3,
        priority: 30,
    },


    {
        id: 'airbot_success',
        source: '/sounds/sfx/airbot/airbot_success.mp3',
        priority: 100,
    },
    {
        id: 'airbot_error',
        source: '/sounds/sfx/airbot/airbot_error.mp3',
        priority: 100,
    },
    {
        id: 'airbot_needsyou',
        source: '/sounds/sfx/airbot/airbot_needsyou.mp3',
        priority: 100,
    },
    {
        id: 'airbot_processing',
        source: '/sounds/sfx/airbot/airbot_processing.mp3',
        priority: 100,
    }
]);