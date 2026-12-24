// src/lib/aerolux/airbot/airbotNodeDef.js
// Airbot node descriptor

import { nullField } from '../kinetic/field.js';

export const SUNSET_STOPS = Object.freeze([
    '#3a86ff',
    '#8e6bff',
    '#ff8c42',
    '#ffd166',
    '#fff6ea',
]);

export const AIRBOT_NODE_DEF = Object.freeze({
    id: 'airbot',
    label: 'Airbot',
    labelKey: 'airbot.nodeLabel',
    icon: 'airbot',
    color: 'linear-gradient(#3a86ff, #8e6bff, #ff8c42, #ffd166, #fff6ea)',
    glowColor: '#8e6bff',
    isGradient: true,
    accentGradient: SUNSET_STOPS,
    category: 'airbot',
    subcategory: null,
    kind: 'stateless',
    role: 'airbot',
    hasInput: false,
    hasOutput: false,
    isMultiInput: false,
    internal: false,
    hint: 'Open to ask Airbot for advice, or fix something on this graph.',
    hintKey: 'airbot.nodeHint',
    params: {},
    createField: () => nullField,
});
