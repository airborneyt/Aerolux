// src/lib/aerolux/ambience/ambienceLocation.js
export const LAT_RANGE = [-90, 90];
export const LON_RANGE = [-180, 180];

function checkRange(value, [min, max], axis) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { key: `ambience.location.error.${axis}MustBeNumber`, params: {} };
    }
    if (value < min || value > max) {
        return { key: `ambience.location.error.${axis}Range`, params: { min, max } };
    }
    return null;
}

export function validateLatitude(value) {
    return checkRange(value, LAT_RANGE, 'latitude');
}

export function validateLongitude(value) {
    return checkRange(value, LON_RANGE, 'longitude');
}

export function formatLatitude(value) {
    return {
        key: value < 0 ? 'ambience.location.latitudeSouth' : 'ambience.location.latitudeNorth',
        params: { value: Math.abs(value).toFixed(4) },
    };
}

export function formatLongitude(value) {
    return {
        key: value < 0 ? 'ambience.location.longitudeWest' : 'ambience.location.longitudeEast',
        params: { value: Math.abs(value).toFixed(4) },
    };
}

export function formatPair(lat, lon) {
    return { latitude: formatLatitude(lat), longitude: formatLongitude(lon) };
}

/**
 * parses one line of coordinates. accepted forms:
 *   "35.68, 139.65"        "35.68 139.65"       "-33.87 151.21"
 *   "35.68 N, 139.65 E"    "33.87 S 151.21 E"   "35.68°N 139.65°E"
 *   "139.65 E 35.68 N"     (the two parts may come in either order)
 */
export function parseCoordinates(text) {
    const cleaned = String(text)
        .replace(/[°º]/g, ' ')
        .replace(/,/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const match = cleaned.match(/^([+-]?\d+(?:\.\d+)?)\s*([NSEW])?\s+([+-]?\d+(?:\.\d+)?)\s*([NSEW])?$/i);
    if (!match) {
        return { ok: false, error: { key: 'ambience.location.error.enterTwoNumbers', params: {} } };
    }

    let first = { value: parseFloat(match[1]), hemi: match[2]?.toUpperCase() ?? null };
    let second = { value: parseFloat(match[3]), hemi: match[4]?.toUpperCase() ?? null };

    // an E or W on the first part, or an N or S on the second, means the parts came in the other order
    if ((first.hemi === 'E' || first.hemi === 'W') || (second.hemi === 'N' || second.hemi === 'S')) {
        [first, second] = [second, first];
    }

    if (first.hemi === 'E' || first.hemi === 'W' || second.hemi === 'N' || second.hemi === 'S') {
        return { ok: false, error: { key: 'ambience.location.error.hemisphereAxis', params: {} } };
    }

    let lat = first.value;
    if (first.hemi === 'S') lat = -Math.abs(lat);
    if (first.hemi === 'N') lat = Math.abs(lat);

    let lon = second.value;
    if (second.hemi === 'W') lon = -Math.abs(lon);
    if (second.hemi === 'E') lon = Math.abs(lon);

    const latError = validateLatitude(lat);
    if (latError) return { ok: false, error: latError };
    const lonError = validateLongitude(lon);
    if (lonError) return { ok: false, error: lonError };

    return { ok: true, lat, lon };
}

export function parseAxis(text, axis) {
    const cleaned = String(text).replace(/[°º]/g, '').trim();
    const match = cleaned.match(/^([+-]?\d+(?:\.\d+)?)\s*([NSEW])?$/i);
    if (!match) {
        return {
            ok: false,
            error: {
                key: axis === 'lat' ? 'ambience.location.error.latitudeExample' : 'ambience.location.error.longitudeExample',
                params: {},
            },
        };
    }
    let value = parseFloat(match[1]);
    const hemi = match[2]?.toUpperCase();
    if (axis === 'lat') {
        if (hemi === 'E' || hemi === 'W') {
            return { ok: false, error: { key: 'ambience.location.error.latitudeHemisphere', params: {} } };
        }
        if (hemi === 'S') value = -Math.abs(value);
        if (hemi === 'N') value = Math.abs(value);
        const error = validateLatitude(value);
        return error ? { ok: false, error } : { ok: true, value };
    }
    if (hemi === 'N' || hemi === 'S') {
        return { ok: false, error: { key: 'ambience.location.error.longitudeHemisphere', params: {} } };
    }
    if (hemi === 'W') value = -Math.abs(value);
    if (hemi === 'E') value = Math.abs(value);
    const error = validateLongitude(value);
    return error ? { ok: false, error } : { ok: true, value };
}
