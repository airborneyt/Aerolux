// src/lib/aerolux/home/tips.js

const stop = (id, pos, ci) => ({ id, pos, ci });
const vel = (stops, extra = {}) => ({
  stops, steps: 16, algorithm: 'vivid', easing: 'linear', hslDir: 'shortest', hueShift: 0,
  tint: { ci: null, str: 0, fade: null },
  envelope: { shape: 'none', attack: 0, release: 0, floor: 0 },
  selStop: stops[0]?.id ?? null,
  ...extra,
});

// palette indices (DEFAULT_PALETTE)
const RED = 68, ORANGE = 12, YELLOW = 16, BLUE = 44, GREEN = 93,
  TEAL = 97, DEEP = 105, PURPLE = 112, VIOLET = 117, PINK = 124, WHITE = 1;

const node = (instanceId, nodeId, x, y, extra = {}) =>
  ({ instanceId, nodeId, position: { x, y }, enabled: true, ...extra });
const wire = (fromId, toId) =>
  ({ id: `w-${fromId}-${toId}`, fromId, toId, fromPort: 'output', toPort: 'input' });
const graph = (nodes, wires = [], extra = {}) =>
  ({ nodes, wires, selected: [], boxSelect: null, ...extra });

const demoGraph = (firstNodeId, extra = {}) => graph(
  [
    node('n1', firstNodeId, 16, 96),
    node('n2', 'blend', 316, 36),
    node('n3', 'output', 604, 120),
  ],
  [wire('n1', 'n2'), wire('n2', 'n3')],
  extra,
);

const DESIGN_ROWS = [
  vel([stop(0, 0, RED), stop(1, 1, BLUE)]),
  vel([stop(0, 0, RED), stop(1, 0.5, GREEN), stop(2, 1, BLUE)]),
  vel([stop(0, 0, ORANGE), stop(1, 0.3, YELLOW), stop(2, 0.6, GREEN), stop(3, 1, VIOLET)]),
];

export const TUTORIALS = [
  {
    id: 'velocity-shift-snap',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_shift_snap.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_shift_snap.caption1', dur: 1300, zoom: [0.65, 0.28, 1.45], cursor: [0.66, 0.3], state: { vel: vel([stop(0, 0, RED), stop(1, 0.63, GREEN), stop(2, 1, BLUE)], { selStop: 1 }) } },
      { captionKey: 'home.tips.velocity_shift_snap.caption2', dur: 1100, verdict: 'fault', state: { vel: vel([stop(0, 0, RED), stop(1, 0.63, GREEN), stop(2, 1, BLUE)], { selStop: 1 }) } },
      { captionKey: 'home.tips.velocity_shift_snap.caption3', dur: 1700, zoom: [0.65, 0.28, 1.45], keys: ['Shift'], cursor: [0.66, 0.3], state: { vel: vel([stop(0, 0, RED), stop(1, 0.65, GREEN), stop(2, 1, BLUE)], { selStop: 1 }) } },
      { captionKey: 'home.tips.velocity_shift_snap.caption4', dur: 1600, verdict: 'done', state: { vel: vel([stop(0, 0, RED), stop(1, 0.65, GREEN), stop(2, 1, BLUE)], { selStop: 1 }) } },
    ],
  },
  {
    id: 'velocity-hsl-rainbow',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_hsl_rainbow.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_hsl_rainbow.caption1', dur: 1200, state: { vel: vel([stop(0, 0, RED), stop(1, 1, RED)], { steps: 32, algorithm: 'rgb', selStop: null }) } },
      { captionKey: 'home.tips.velocity_hsl_rainbow.caption2', dur: 1800, state: { vel: vel([stop(0, 0, RED), stop(1, 1, RED)], { steps: 32, algorithm: 'hsl', hslDir: 'longest', selStop: null }) } },
      { captionKey: 'home.tips.velocity_hsl_rainbow.caption3', dur: 1600, verdict: 'done', state: { vel: vel([stop(0, 0, RED), stop(1, 1, RED)], { steps: 32, algorithm: 'hsl', hslDir: 'longest', selStop: null }) } },
    ],
  },
  {
    id: 'velocity-randomise',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_randomise.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_randomise.caption1', dur: 1200, keys: ['R'], state: { vel: vel([stop(0, 0, TEAL), stop(1, 0.5, RED), stop(2, 1, PINK)]) } },
      { captionKey: 'home.tips.velocity_randomise.caption2', dur: 1400, keys: ['R'], state: { vel: vel([stop(0, 0, ORANGE), stop(1, 0.4, YELLOW), stop(2, 1, DEEP)]) } },
      { captionKey: 'home.tips.velocity_randomise.caption3', dur: 1500, verdict: 'done', state: { vel: vel([stop(0, 0, GREEN), stop(1, 0.35, PINK), stop(2, 0.7, YELLOW), stop(3, 1, BLUE)]) } },
    ],
  },
  {
    id: 'velocity-export-midi',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_export_midi.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_export_midi.caption1', dur: 1300, state: { vel: vel([stop(0, 0, RED), stop(1, 1, BLUE)], { selStop: null }), pads: 0 } },
      { captionKey: 'home.tips.velocity_export_midi.caption2', dur: 1400, cursor: [0.68, 0.72], state: { vel: vel([stop(0, 0, RED), stop(1, 1, BLUE)], { selStop: null }), pads: 0.6 } },
      { captionKey: 'home.tips.velocity_export_midi.caption3', dur: 1600, verdict: 'done', state: { vel: vel([stop(0, 0, RED), stop(1, 1, BLUE)], { selStop: null }), pads: 1 } },
    ],
  },
  {
    id: 'velocity-lab',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_lab.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_lab.caption1', dur: 1400, zoom: [0.5, 0.3, 1.3], state: { vel: vel([stop(0, 0, RED), stop(1, 1, BLUE)], { steps: 32, algorithm: 'rgb', selStop: null }), compare: true } },
      { captionKey: 'home.tips.velocity_lab.caption2', dur: 1400, verdict: 'fault', state: { vel: vel([stop(0, 0, RED), stop(1, 1, BLUE)], { steps: 32, algorithm: 'rgb', selStop: null }), compare: true } },
      { captionKey: 'home.tips.velocity_lab.caption3', dur: 1700, verdict: 'done', state: { vel: vel([stop(0, 0, RED), stop(1, 1, BLUE)], { steps: 32, algorithm: 'lab', selStop: null }), compare: true } },
    ],
  },
  {
    id: 'velocity-drop-txt',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_drop_txt.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_drop_txt.caption1', dur: 1200, state: { vel: vel([stop(0, 0, RED), stop(1, 1, BLUE)]), drop: 'idle' } },
      { captionKey: 'home.tips.velocity_drop_txt.caption2', dur: 1500, cursor: [0.72, 0.68], state: { vel: vel([stop(0, 0, RED), stop(1, 1, BLUE)]), drop: 'over' } },
      { captionKey: 'home.tips.velocity_drop_txt.caption3', dur: 1500, verdict: 'done', state: { vel: vel([stop(0, 0, ORANGE), stop(1, 0.3, YELLOW), stop(2, 0.55, GREEN), stop(3, 0.8, BLUE), stop(4, 1, VIOLET)]), drop: 'done' } },
    ],
  },
  {
    id: 'velocity-python-fan',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_python_fan.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_python_fan.caption1', dur: 1200, state: { vel: vel([stop(0, 0, RED), stop(1, 0.5, VIOLET), stop(2, 1, BLUE)], { selStop: null }), fan: 1 } },
      { captionKey: 'home.tips.velocity_python_fan.caption2', dur: 1500, state: { vel: vel([stop(0, 0, RED), stop(1, 0.5, VIOLET), stop(2, 1, BLUE)], { selStop: null }), fan: 1 } },
      { captionKey: 'home.tips.velocity_python_fan.caption3', dur: 1700, verdict: 'done', state: { vel: vel([stop(0, 0, RED), stop(1, 0.5, VIOLET), stop(2, 1, BLUE)], { selStop: null }), fan: 3 } },
    ],
  },
  {
    id: 'velocity-tint-pastel',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_tint_pastel.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_tint_pastel.caption1', dur: 1200, zoom: [0.32, 0.3, 1.4], state: { vel: vel([stop(0, 0, PURPLE), stop(1, 1, BLUE)], { algorithm: 'rgb', tint: { ci: WHITE, str: 0, fade: null }, selStop: null }), tintRow: true } },
      { captionKey: 'home.tips.velocity_tint_pastel.caption2', dur: 1600, state: { vel: vel([stop(0, 0, PURPLE), stop(1, 1, BLUE)], { algorithm: 'rgb', tint: { ci: WHITE, str: 35, fade: null }, selStop: null }), tintRow: true } },
      { captionKey: 'home.tips.velocity_tint_pastel.caption3', dur: 1600, verdict: 'done', state: { vel: vel([stop(0, 0, PURPLE), stop(1, 1, BLUE)], { algorithm: 'rgb', tint: { ci: WHITE, str: 35, fade: null }, selStop: null }), tintRow: true } },
    ],
  },
  {
    id: 'velocity-bell',
    editor: 'velocity',
    titleKey: 'home.tips.velocity_bell.title',
    visual: 'velocity',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.velocity_bell.caption1', dur: 1500, zoom: [0.5, 0.3, 1.35], state: { vel: vel([stop(0, 0, BLUE), stop(1, 1, VIOLET)], { algorithm: 'rgb', envelope: { shape: 'bell', attack: 0, release: 0, floor: 0.65 }, selStop: null }) } },
      { captionKey: 'home.tips.velocity_bell.caption2', dur: 1700, state: { vel: vel([stop(0, 0, BLUE), stop(1, 1, VIOLET)], { algorithm: 'rgb', envelope: { shape: 'bell', attack: 0, release: 0, floor: 0.3 }, selStop: null }) } },
      { captionKey: 'home.tips.velocity_bell.caption3', dur: 1500, verdict: 'done', state: { vel: vel([stop(0, 0, BLUE), stop(1, 1, VIOLET)], { algorithm: 'rgb', envelope: { shape: 'bell', attack: 0, release: 0, floor: 0.3 }, selStop: null }) } },
    ],
  },
  {
    id: 'kinetic-box-select',
    editor: 'kinetic',
    titleKey: 'home.tips.kinetic_box_select.title',
    visual: 'kinetic',
    action: { page: 'kinetic', labelKey: 'home.tips.actionOpenKinetic' },
    steps: [
      { captionKey: 'home.tips.kinetic_box_select.caption1', dur: 1300, cursor: [0.2, 0.5], state: { graph: demoGraph('noise', { selected: ['n1'] }) } },
      { captionKey: 'home.tips.kinetic_box_select.caption2', dur: 1100, verdict: 'fault', state: { graph: demoGraph('noise', { selected: ['n1'] }) } },
      { captionKey: 'home.tips.kinetic_box_select.caption3', dur: 1700, keys: ['Shift'], cursor: [0.62, 0.55], state: { graph: demoGraph('noise', { selected: ['n1', 'n2'], boxSelect: { startX: 4, startY: 24, endX: 520, endY: 190 } }) } },
      { captionKey: 'home.tips.kinetic_box_select.caption4', dur: 1500, verdict: 'done', state: { graph: demoGraph('noise', { selected: ['n1', 'n2', 'n3'] }) } },
    ],
  },
  {
    id: 'kinetic-clip-node',
    editor: 'kinetic',
    titleKey: 'home.tips.kinetic_clip_node.title',
    visual: 'kinetic',
    action: { page: 'kinetic', labelKey: 'home.tips.actionOpenKinetic' },
    steps: [
      { captionKey: 'home.tips.kinetic_clip_node.caption1', dur: 1400, state: { graph: graph([node('n1', 'clipImport', 16, 96, { enabled: false }), node('n2', 'blend', 316, 36), node('n3', 'output', 604, 120)], []) } },
      { captionKey: 'home.tips.kinetic_clip_node.caption2', dur: 1500, state: { graph: demoGraph('clipImport') } },
      { captionKey: 'home.tips.kinetic_clip_node.caption3', dur: 1700, verdict: 'done', state: { graph: demoGraph('clipImport', { selected: ['n1'] }) } },
    ],
  },
  {
    id: 'kinetic-stage-placement',
    editor: 'kinetic',
    titleKey: 'home.tips.kinetic_stage_placement.title',
    visual: 'stage',
    action: { page: 'kinetic', labelKey: 'home.tips.actionOpenKinetic' },
    steps: [
      { captionKey: 'home.tips.kinetic_stage_placement.caption1', dur: 1400, cursor: [0.62, 0.45], state: { free: false } },
      { captionKey: 'home.tips.kinetic_stage_placement.caption2', dur: 1100, verdict: 'fault', state: { free: false } },
      { captionKey: 'home.tips.kinetic_stage_placement.caption3', dur: 1700, keys: ['Shift'], state: { free: true } },
      { captionKey: 'home.tips.kinetic_stage_placement.caption4', dur: 1600, verdict: 'done', state: { free: true } },
    ],
  },
  {
    id: 'kinetic-saved-gradients',
    editor: 'kinetic',
    titleKey: 'home.tips.kinetic_saved_gradients.title',
    visual: 'kinetic-grad',
    action: { page: 'kinetic', labelKey: 'home.tips.actionOpenKinetic' },
    steps: [
      { captionKey: 'home.tips.kinetic_saved_gradients.caption1', dur: 1300, state: { phase: 0, vel: vel([stop(0, 0, RED), stop(1, 0.35, YELLOW), stop(2, 0.65, GREEN), stop(3, 1, BLUE)], { selStop: null }), graph: graph([node('n1', 'noise', 16, 96), node('n2', 'blend', 316, 36), node('n3', 'output', 604, 120)], []) } },
      { captionKey: 'home.tips.kinetic_saved_gradients.caption2', dur: 1500, state: { phase: 1, vel: vel([stop(0, 0, RED), stop(1, 0.35, YELLOW), stop(2, 0.65, GREEN), stop(3, 1, BLUE)], { selStop: null }), graph: demoGraph('noise', { selected: ['n1'] }) } },
      { captionKey: 'home.tips.kinetic_saved_gradients.caption3', dur: 1600, verdict: 'done', state: { phase: 2, vel: vel([stop(0, 0, RED), stop(1, 0.35, YELLOW), stop(2, 0.65, GREEN), stop(3, 1, BLUE)], { selStop: null }), graph: demoGraph('noise', { selected: ['n1'] }) } },
    ],
  },
  {
    id: 'general-airbot-orb',
    editor: 'general',
    titleKey: 'home.tips.general_airbot_orb.title',
    visual: 'orb',
    action: { page: 'velocity', labelKey: 'home.tips.actionOpenVelocity' },
    steps: [
      { captionKey: 'home.tips.general_airbot_orb.caption1', dur: 1400, state: { mode: 'listen' } },
      { captionKey: 'home.tips.general_airbot_orb.caption2', dur: 1500, state: { mode: 'work' } },
      { captionKey: 'home.tips.general_airbot_orb.caption3', dur: 1700, verdict: 'done', state: { mode: 'done' } },
    ],
  },
  {
    id: 'general-alt-modified',
    editor: 'general',
    titleKey: 'home.tips.general_alt_modified.title',
    visual: 'alt',
    action: null,
    steps: [
      { captionKey: 'home.tips.general_alt_modified.caption1', dur: 1300, state: { alt: false } },
      { captionKey: 'home.tips.general_alt_modified.caption2', dur: 1300, keys: ['Alt'], state: { alt: false } },
      { captionKey: 'home.tips.general_alt_modified.caption3', dur: 1600, verdict: 'done', state: { alt: true } },
    ],
  },
];

export default TUTORIALS;
