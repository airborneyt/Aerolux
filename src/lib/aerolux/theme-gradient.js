// src/lib/aerolux/theme-gradient.js
export function defaultGradient(mode) {
    return {
        type: 'linear', space: 'oklab', angle: 135, surfaces: 'tint', surfaceGradient: null,
        surfaceModes: { shell: 'tint', panels: 'tint', buttons: 'solid' },
        stops: (mode === 'light' ? ['#f2ece0', '#dceafb'] : ['#0c0f1c', '#24213d'])
            .map((colour, i) => ({ colour, position: i * 100, opacity: 100 })),
    };
}

export function gradientCSS(gradient, tint = false) {
    if (!gradient?.stops?.length) return 'none';
    let space = ['srgb', 'hsl', 'oklab', 'oklch'].includes(gradient.space) ? gradient.space : 'oklab';
    if (['hsl', 'oklch'].includes(space) && ['shorter', 'longer', 'increasing', 'decreasing'].includes(gradient.hueDirection)) {
        space += ' ' + gradient.hueDirection + ' hue';
    }
    const stops = gradient.stops.map(stop => {
        const opacity = (stop.opacity ?? 100) * (tint ? 0.16 : 1);
        return `color-mix(in srgb, ${stop.colour} ${opacity}%, transparent) ${stop.position}%`;
    }).join(', ');
    const angle = gradient.angle ?? 135;
    if (gradient.type === 'radial') return `radial-gradient(ellipse at center in ${space}, ${stops})`;
    return `linear-gradient(${angle}deg in ${space}, ${stops})`;
}

export function normalizeGradient(gradient) {
    if (!gradient) return gradient;
    return {
        ...gradient,
        type: gradient.type === 'conic' ? 'radial' : gradient.type,
        surfaceGradient: gradient.surfaceGradient ? normalizeGradient(gradient.surfaceGradient) : gradient.surfaceGradient,
    };
}

function rgb(hex) {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}

function sample(stops, position) {
    const sorted = [...stops].sort((a, b) => a.position - b.position);
    let right = sorted.findIndex(stop => stop.position >= position);
    if (right < 0) right = sorted.length - 1;
    const b = sorted[right], a = sorted[Math.max(0, right - 1)];
    const t = b.position === a.position ? 0 : Math.max(0, Math.min(1, (position - a.position) / (b.position - a.position)));
    return { rgb: rgb(a.colour).map((v, i) => v + (rgb(b.colour)[i] - v) * t),
        opacity: a.opacity + (b.opacity - a.opacity) * t };
}

export function solidGradient(colour) {
    return { type: 'linear', space: 'oklab', angle: 135, stops: [
        { colour, position: 0, opacity: 100 }, { colour, position: 100, opacity: 100 },
    ] };
}

export function interpolateGradient(from, to, t) {
    const positions = [...new Set([0, 100, ...from.stops.map(s => s.position), ...to.stops.map(s => s.position)])].sort((a, b) => a - b);
    const angleDelta = ((to.angle - from.angle + 540) % 360) - 180;
    return {
        type: to.type, space: to.space, hueDirection: to.hueDirection,
        angle: from.angle + angleDelta * t,
        stops: positions.map(position => {
            const a = sample(from.stops, position), b = sample(to.stops, position);
            const colour = '#' + a.rgb.map((v, i) =>
                Math.round(v + (b.rgb[i] - v) * t).toString(16).padStart(2, '0')).join('');
            return { colour, position, opacity: a.opacity + (b.opacity - a.opacity) * t };
        }),
    };
}
