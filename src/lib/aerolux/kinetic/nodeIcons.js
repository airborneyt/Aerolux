// src/lib/aerolux/kinetic/nodeIcons.js
// line-icon set for kinetic nodes
// icons render in a 24x24 grid with identical stroke weight and optical scale

const fmt = value => Number(value.toFixed(2));

export function circlePath(cx, cy, radius) {
    const r = fmt(radius);
    return `M ${fmt(cx - radius)} ${fmt(cy)} a ${r} ${r} 0 1 0 ${fmt(radius * 2)} 0 a ${r} ${r} 0 1 0 ${fmt(-radius * 2)} 0`;
}

export function rectPath(x, y, width, height, radius = 0) {
    if (!radius) return `M ${x} ${y} h ${width} v ${height} h ${-width} Z`;
    const w = width, h = height, r = radius;
    return [
        `M ${x + r} ${y}`,
        `h ${w - r * 2}`,
        `a ${r} ${r} 0 0 1 ${r} ${r}`,
        `v ${h - r * 2}`,
        `a ${r} ${r} 0 0 1 ${-r} ${r}`,
        `h ${-(w - r * 2)}`,
        `a ${r} ${r} 0 0 1 ${-r} ${-r}`,
        `v ${-(h - r * 2)}`,
        `a ${r} ${r} 0 0 1 ${r} ${-r}`,
        'Z',
    ].join(' ');
}

const filled = d => ({ d, fill: true });
const dot = (cx, cy, radius) => filled(circlePath(cx, cy, radius));

const GROUP_INPUT = [
    'M4 8V5h16v14H4v-3',
    'M8 12h10',
    'M15 9l3 3-3 3',
];

export const NODE_ICONS = {
    // generators
    clipImport: [
        rectPath(4, 5, 16, 14, 2),
        'M12 8v6',
        'M9 11l3 3 3-3',
    ],
    text: [
        'M5 6h14',
        'M12 6v13',
    ],
    sweep: [
        'M4 12h14',
        'M14 8l4 4-4 4',
        'M4 8h6',
        'M4 16h6',
    ],
    ripple: [
        circlePath(12, 12, 2),
        circlePath(12, 12, 5.5),
        circlePath(12, 12, 9),
    ],
    spiral: [
        'M 12.35 12 C 12.42 12.17 12.93 12.71 12.76 13.05 C 12.59 13.39 11.93 14.05 11.34 14.03 C 10.75 14.01 9.59 13.61 9.2 12.91 C 8.81 12.21 8.52 10.71 8.98 9.81 C 9.45 8.91 10.79 7.65 12 7.5 C 13.21 7.35 15.3 7.85 16.25 8.91 C 17.2 9.97 18.07 12.27 17.71 13.86 C 17.35 15.44 15.77 17.71 14.08 18.41 C 12.4 19.11 9.32 19.12 7.61 18.05 C 5.89 16.98 4.43 13.01 3.8 12',
    ],
    noise: [
        'M4 7h2.5',
        'M10 5h2.5',
        'M16 8h3',
        'M6 12h2.5',
        'M12 11h2.5',
        'M17 15h2.5',
        'M4 18h2.5',
        'M10 19h2.5',
        'M15.5 18h3',
    ],
    waveform: [
        'M3 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0',
    ],
    flash: [
        'M13 2 5 13h6l-1 9 8-11h-6l1-9Z',
    ],
    flower: [
        'M 12 12 C 9.9 10.1 9.3 6.7 12 4 C 14.7 6.7 14.1 10.1 12 12 Z',
        'M 12 12 C 13.16 9.42 16.21 7.79 19.61 9.53 C 17.87 12.93 14.46 13.41 12 12 Z',
        'M 12 12 C 14.82 12.3 17.3 14.7 16.7 18.47 C 12.93 17.87 11.42 14.77 12 12 Z',
        'M 12 12 C 12.58 14.77 11.07 17.87 7.3 18.47 C 6.7 14.7 9.18 12.3 12 12 Z',
        'M 12 12 C 9.54 13.41 6.13 12.93 4.39 9.53 C 7.79 7.79 10.84 9.42 12 12 Z',
        circlePath(12, 12, 1.7),
    ],
    rainfall: [
        'M7 15a4 4 0 0 1 .5-8 5 5 0 0 1 9.5 1.5A3.5 3.5 0 0 1 17 15H7Z',
        'M8 18l-1 2',
        'M12 18l-1 2',
        'M16 18l-1 2',
    ],
    checkerboard: [
        rectPath(4, 4, 16, 16, 1),
        filled(rectPath(4, 4, 4, 4)),
        filled(rectPath(12, 4, 4, 4)),
        filled(rectPath(8, 8, 4, 4)),
        filled(rectPath(16, 8, 4, 4)),
        filled(rectPath(4, 12, 4, 4)),
        filled(rectPath(12, 12, 4, 4)),
        filled(rectPath(8, 16, 4, 4)),
        filled(rectPath(16, 16, 4, 4)),
    ],
    noteNode: [
        'M9 18V5l10-2v13',
        circlePath(6, 18, 3),
        circlePath(16, 16, 3),
    ],
    spline: [
        'M4 18C8 4 15 20 20 6',
        circlePath(4, 18, 1.6),
        circlePath(20, 6, 1.6),
    ],

    // shapes
    circle: [circlePath(12, 12, 8.5)],
    ellipse: ['M3.5 12a8.5 5.5 0 1 0 17 0a8.5 5.5 0 1 0-17 0'],
    square: [rectPath(5, 5, 14, 14, 1.5)],
    rectangle: [rectPath(3.5, 7, 17, 10, 1.5)],
    triangle: ['M12 4 21 19H3Z'],
    star: ['M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z'],
    polygon: ['M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9Z'],
    x: ['M6 6l12 12', 'M18 6 6 18'],
    plus: ['M12 4v16', 'M4 12h16'],
    heart: ['M12 20s-7-4.3-7-9.6A4 4 0 0 1 12 7a4 4 0 0 1 7 3.4C19 15.7 12 20 12 20Z'],

    // transforms
    rotate: [
        'M18.13 17.14 A 8 8 0 1 1 18.13 6.86',
        filled('M18.13 6.86 L14.74 5.78 L17.66 3.34 Z'),
        dot(12, 12, 1.7),
    ],
    shift: [
        'M12 3v18',
        'M3 12h18',
        'M9 6l3-3 3 3',
        'M9 18l3 3 3-3',
        'M6 9l-3 3 3 3',
        'M18 9l3 3-3 3',
    ],
    scale: [
        'M4 9V4h5',
        'M20 9V4h-5',
        'M4 15v5h5',
        'M20 15v5h-5',
        rectPath(9, 9, 6, 6, 1),
    ],
    mirror: [
        'M12 4v16',
        'M9 7 4 12l5 5Z',
        'M15 7l5 5-5 5Z',
    ],
    flip: [
        'M4 12h16',
        'M7 9l5-5 5 5Z',
        'M7 15l5 5 5-5Z',
    ],

    // colour
    hueShift: [
        'M4 12a8 8 0 0 1 13.7-5.6',
        filled('M17.7 6.4 L14.03 5.55 L16.85 2.73 Z'),
        'M20 12a8 8 0 0 1-13.7 5.6',
        filled('M6.3 17.6 L9.97 18.45 L7.15 21.27 Z'),
    ],
    brightness: [
        circlePath(12, 12, 4),
        'M12 2v2.5',
        'M12 19.5V22',
        'M2 12h2.5',
        'M19.5 12H22',
        'M4.9 4.9l1.8 1.8',
        'M17.3 17.3l1.8 1.8',
        'M19.1 4.9l-1.8 1.8',
        'M6.7 17.3l-1.8 1.8',
    ],
    satMult: [
        'M12 3s6 6.5 6 10.5A6 6 0 0 1 6 13.5C6 9.5 12 3 12 3Z',
        'M9.5 15.5a2.7 2.7 0 0 0 2.5 1.8',
    ],
    contrast: [
        circlePath(12, 12, 8),
        filled('M12 4a8 8 0 0 1 0 16Z'),
    ],
    invert: [
        'M12 3l8 9-8 9-8-9Z',
        filled('M12 3 4 12l8 9Z'),
    ],
    gamma: [
        'M4 19h16',
        'M4 19V5',
        'M5 18c4-1 6-3 7-6s3-5 7-7',
    ],
    posterise: [
        'M4 19h16',
        'M4 19v-3h4v-3h4V9h4V6h4',
    ],
    quantise: [
        rectPath(4, 4, 6, 6, 1),
        rectPath(14, 4, 6, 6, 1),
        rectPath(4, 14, 6, 6, 1),
        rectPath(14, 14, 6, 6, 1),
    ],

    // temporal
    timeRemap: [
        'M6 3h12',
        'M6 21h12',
        'M7 3c0 5 5 6 5 9s-5 4-5 9',
        'M17 3c0 5-5 6-5 9s5 4 5 9',
    ],
    pingPong: [
        'M4 8h14',
        'M14 4l4 4-4 4',
        'M20 16H6',
        'M10 12l-4 4 4 4',
    ],
    loop: [
        'M18.13 17.14 A 8 8 0 1 1 18.13 6.86',
        filled('M18.13 6.86 L14.74 5.78 L17.66 3.34 Z'),
        filled('M10.3 8.7 L16 12 L10.3 15.3 Z'),
    ],
    delay: [
        circlePath(12, 13, 7),
        'M12 9v4l2.5 1.5',
        'M9.5 3h5',
        'M12 3v3',
    ],
    clockScale: [
        circlePath(13.5, 12, 7),
        'M13.5 8v4l2.5 1.5',
        'M2 9h3',
        'M2 12h2.5',
        'M2 15h3',
    ],

    // utility
    blend: [
        circlePath(9, 12, 6),
        circlePath(15, 12, 6),
    ],
    mask: [
        circlePath(9, 12, 5.5),
        rectPath(11, 6.5, 8, 11, 1.5),
    ],
    math: [
        'M5 12h6',
        'M8 9v6',
        'M14 9l5 6',
        'M19 9l-5 6',
    ],
    logic: [
        'M5 6h5a6 6 0 0 1 0 12H5Z',
        'M10 12h10',
        'M2 9h3',
        'M2 15h3',
    ],
    selection: [
        'M4 8V4h4',
        'M16 4h4v4',
        'M20 16v4h-4',
        'M8 20H4v-4',
        dot(12, 12, 2.5),
    ],
    groupInput: GROUP_INPUT,
    groupInputB: GROUP_INPUT,
    composite: [
        rectPath(4, 8, 11, 11, 2),
        rectPath(9, 4, 11, 11, 2),
    ],
    output: [
        'M4 6h10v12H4Z',
        'M14 12h6',
        'M17 9l3 3-3 3',
    ],

    // simulations
    trail: [
        filled(circlePath(17.5, 6.5, 2.8)),
        filled(circlePath(13.2, 9.6, 2.2)),
        filled(circlePath(9.5, 11.8, 1.6)),
        filled(circlePath(6.6, 14.6, 1.15)),
        filled(circlePath(4.6, 18, 0.8)),
    ],
    gameOfLife: [
        rectPath(4, 4, 5, 5, 1),
        rectPath(15, 4, 5, 5, 1),
        filled(rectPath(9.5, 9.5, 5, 5, 1)),
        rectPath(4, 15, 5, 5, 1),
        rectPath(15, 15, 5, 5, 1),
    ],
    diffusion: [
        dot(12, 12, 2.1),
        dot(12, 7.5, 1.3),
        dot(16.5, 12, 1.3),
        dot(12, 16.5, 1.3),
        dot(7.5, 12, 1.3),
        dot(16.95, 7.05, 0.95),
        dot(16.95, 16.95, 0.95),
        dot(7.05, 16.95, 0.95),
        dot(7.05, 7.05, 0.95),
    ],
    attractor: [
        circlePath(12, 12, 7.5),
        dot(12, 12, 2),
        dot(17.3, 8.2, 1.4),
    ],
    flowField: [
        'M4 7c4-4 12 4 16 0',
        'M4 12c4-4 12 4 16 0',
        'M4 17c4-4 12 4 16 0',
    ],
    flocking: [
        'M4 8l3-3 3 3',
        'M13 11l3-3 3 3',
        'M7 17l3-3 3 3',
        'M15 20l2-2 2 2',
    ],
    reactionDiffusion: [
        dot(8, 8, 2),
        dot(16, 10, 1.6),
        dot(10, 16, 1.7),
        circlePath(17, 17, 2.5),
    ],

    // modifiers
    gravity: [
        'M12 3v14',
        'M7 12l5 5 5-5',
        'M5 21h14',
    ],
    wind: [
        'M3 8h11a3 3 0 1 0-3-3',
        'M3 12h16a3 3 0 1 1-3 3',
        'M3 16h9a2.5 2.5 0 1 1-2.5 2.5',
    ],
    drag: [
        circlePath(15, 12, 4),
        'M3 9h6',
        'M3 12h5',
        'M3 15h6',
    ],
    vortex: [
        'M12 4a8 8 0 1 1-5.7 2.3',
        'M12 8a4 4 0 1 1-2.8 1.2',
        'M12 12a1.2 1.2 0 1 1-.8.4',
    ],
    magnetic: [
        'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4Z',
        'M6 7h4',
        'M14 7h4',
    ],
    explode: [
        dot(12, 12, 2),
        'M12 2v4',
        'M12 18v4',
        'M2 12h4',
        'M18 12h4',
        'M5 5l2.8 2.8',
        'M16.2 16.2 19 19',
        'M19 5l-2.8 2.8',
        'M7.8 16.2 5 19',
    ],
    collision: [
        filled(circlePath(5.5, 12, 2.5)),
        filled(circlePath(18.5, 12, 2.5)),
        'M12 6v3',
        'M12 15v3',
        'M9.5 7.5l1.5 2',
        'M14.5 7.5 13 9.5',
        'M9.5 16.5l1.5-2',
        'M14.5 16.5 13 14.5',
    ],
    atomise: [
        dot(12, 12, 1.5),
        dot(5, 6, 1.4),
        dot(18.5, 7, 1.6),
        dot(6, 18, 1.5),
        dot(17.5, 17.5, 1.4),
        dot(12, 4, 1),
        dot(20, 12, 1),
        dot(4, 12, 1),
        dot(12, 20, 1),
    ],
    turbulence: [
        'M3 8c2-4 4 4 6 0s4-4 6 0 4 4 6 0',
        'M3 16c2 4 4-4 6 0s4 4 6 0 4-4 6 0',
    ],
    shiver: [
        'M8 3 6 7l4 3-4 4 4 3-2 4',
        'M16 3l-2 4 4 3-4 4 4 3-2 4',
    ],

    // airbot: speechless face
    airbot: [
        circlePath(12, 12, 9),
        dot(8.75, 11, 1.25),
        dot(15.25, 11, 1.25),
    ],
};

NODE_ICONS.default = [circlePath(12, 12, 8.5)];

export function nodeIconPaths(icon) {
    return NODE_ICONS[icon] ?? NODE_ICONS.default;
}
