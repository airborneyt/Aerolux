// bridge-net.js [node.script bridge-net.js]
// AeroFlux Network Half
//
// this file holds the ws connection to aerolux's local bridge server and
// transmits json message envelopes back and forth
// anything involving tracks clips or transport (i.e. liveAPI) is in
// live-side.js
//
// bridge port: 39511
//
// wire convention between this file and live-side.js –––––––––––––––
// aerolux {"protocol":"aerolux-bridge","version":1,"id":"...", ... }

const maxAPI = require('max-api');
const WebSocket = require('ws');
const protocol = require('./bridge-protocol.js');

const BRIDGE_PORT = 39511;
const BRIDGE_URL = `ws://127.0.0.1:${BRIDGE_PORT}`;

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 10000;
const HEARTBEAT_INTERVAL_MS = 5000;
const HEARTBEAT_TIMEOUT_MS = 60000;
const MAX_ATOM_JSON_CHARS = 8000;
const MAX_SOCKET_BUFFERED_BYTES = 16 * 1024 * 1024;
const MAX_LOW_PRIORITY_BUFFERED_BYTES = 4 * 1024 * 1024;
const MAX_CHUNK_PARTS = 4096;
const MAX_INBOUND_CHUNK_SETS = 16;
const CHUNK_SET_TIMEOUT_MS = 30000;

let socket = null;
let reconnectTimer = null;
let heartbeatTimer = null;
let lastPongAt = 0;
let socketOpenedAt = 0;
let reconnectDelay = RECONNECT_BASE_MS;
let intentionallyClosed = false;

// outbound to max ––––––––––––––––––––––––––––––––––––––––––––––––––

function outletToMax(message) {
    const json = JSON.stringify(message);
    if (json.length <= MAX_ATOM_JSON_CHARS) {
        maxAPI.outlet('aerolux', json);
        return;
    }
    const parts = [];
    for (let offset = 0; offset < json.length; offset += MAX_ATOM_JSON_CHARS) {
        parts.push(json.slice(offset, offset + MAX_ATOM_JSON_CHARS));
    }
    for (let index = 0; index < parts.length; index++) {
        maxAPI.outlet('aerolux_chunk', message.id, index, parts.length, parts[index]);
    }
}

function emitLocal(type, payload) {
    outletToMax(protocol.makeMessage(type, payload));
}

// connection lifecycle –––––––––––––––––––––––––––––––––––––––––––––

function scheduleReconnect() {
    if (intentionallyClosed) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS);
}

function connect() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        return; // already connected/connecting
    }

    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    intentionallyClosed = false;
    maxAPI.post(`AeroFlux: connecting to ${BRIDGE_URL} ...`);

    socket = new WebSocket(BRIDGE_URL, { maxPayload: 16 * 1024 * 1024 });

    socket.on('open', () => {
        socketOpenedAt = Date.now();
        maxAPI.post('AeroFlux: connected.');
        emitLocal(protocol.MESSAGE_TYPES.BRIDGE_CONNECTED, {});
        sendToAerolux(protocol.makeMessage(protocol.MESSAGE_TYPES.CONNECTION_HELLO, {
            peer: 'aerolux-m4l', protocolVersion: protocol.PROTOCOL_VERSION,
        }));
        lastPongAt = Date.now();
        clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
            if (!socket || socket.readyState !== WebSocket.OPEN) return;
            if (Date.now() - lastPongAt > HEARTBEAT_TIMEOUT_MS) {
                maxAPI.post('AeroFlux: bridge heartbeat expired; reconnecting.');
                socket.terminate();
                return;
            }
            sendToAerolux(protocol.makeMessage(protocol.MESSAGE_TYPES.CONNECTION_PING, { sentAt: Date.now() }));
        }, HEARTBEAT_INTERVAL_MS);
    });

    socket.on('message', (data) => {
        let raw;
        try {
            raw = JSON.parse(data.toString());
        } catch (err) {
            maxAPI.post(`AeroFlux: received malformed JSON, dropping: ${err.message}`);
            return;
        }

        const result = protocol.validateMessage(raw);
        if (!result.ok) {
            maxAPI.post(`AeroFlux: received invalid message, dropping: ${result.reason}`);
            // tell the aerolux side what was wrong
            sendToAerolux(protocol.makeErrorMessage(raw && raw.id, result.reason));
            return;
        }
        lastPongAt = Date.now();

        outletToMax(result.message);
    });

    socket.on('close', () => {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
        maxAPI.post('AeroFlux: disconnected.');
        emitLocal(protocol.MESSAGE_TYPES.BRIDGE_DISCONNECTED, { reason: 'connection closed' });
        socket = null;
        if (socketOpenedAt && Date.now() - socketOpenedAt >= 30000) reconnectDelay = RECONNECT_BASE_MS;
        socketOpenedAt = 0;
        if (!intentionallyClosed) scheduleReconnect();
    });

    socket.on('error', (err) => {
        maxAPI.post(`AeroFlux: socket error: ${err.message}`);
        emitLocal(protocol.MESSAGE_TYPES.BRIDGE_ERROR, { error: err.message });
        // 'close' still fires after 'error'
    });
}

function disconnect() {
    intentionallyClosed = true;
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    const hadSocket = !!socket;
    if (socket) {
        socket.removeAllListeners();
        try { socket.close(); } catch (err) { /* already closing */ }
        socket = null;
    }
    socketOpenedAt = 0;
    reconnectDelay = RECONNECT_BASE_MS;
    maxAPI.post('AeroFlux: disconnected (manual).');
    if (hadSocket) emitLocal(protocol.MESSAGE_TYPES.BRIDGE_DISCONNECTED, { reason: 'disconnected' });
}

function sendToAerolux(message) {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
        maxAPI.post(`AeroFlux: cannot send "${message.type}" (not connected).`);
        return false;
    }
    const bufferedBytes = socket.bufferedAmount;
    if (bufferedBytes > MAX_SOCKET_BUFFERED_BYTES ||
        (bufferedBytes > MAX_LOW_PRIORITY_BUFFERED_BYTES &&
            (message.type === protocol.MESSAGE_TYPES.PREVIEW_POSITION || message.type === protocol.MESSAGE_TYPES.TRANSPORT_POSITION))) {
        maxAPI.post(`AeroFlux: dropping overloaded bridge message "${message.type}" (${bufferedBytes} bytes buffered).`);
        return false;
    }
    socket.send(JSON.stringify(message));
    return true;
}

// inbound from max –––––––––––––––––––––––––––––––––––––––––––––––––

function receiveFromLiveSide(jsonString) {
    maxAPI.post('bridge-net got: ' + String(jsonString).slice(0, 80));
    let message;
    try {
        message = JSON.parse(jsonString);
    } catch (err) {
        maxAPI.post(`AeroFlux: live-side.js sent malformed JSON: ${err.message}`);
        return;
    }
    const result = protocol.validateMessage(message);
    if (!result.ok) {
        maxAPI.post(`AeroFlux: live-side.js sent invalid message, dropping: ${result.reason}`);
        return;
    }
    sendToAerolux(result.message);
}

const inboundChunks = new Map();
function pruneInboundChunks(now = Date.now()) {
    for (const [id, entry] of inboundChunks) {
        if (now - entry.createdAt > CHUNK_SET_TIMEOUT_MS) inboundChunks.delete(id);
    }
    while (inboundChunks.size > MAX_INBOUND_CHUNK_SETS) {
        const oldestId = inboundChunks.keys().next().value;
        inboundChunks.delete(oldestId);
    }
}

maxAPI.addHandler('aerolux', receiveFromLiveSide);
maxAPI.addHandler('aerolux_chunk', (messageId, index, total, chunk) => {
    pruneInboundChunks();
    const key = String(messageId);
    const partIndex = Number(index);
    const partCount = Number(total);
    if (!key || !Number.isInteger(partIndex) || !Number.isInteger(partCount) || partIndex < 0 || partIndex >= partCount || partCount < 1 || partCount > MAX_CHUNK_PARTS) return;
    let entry = inboundChunks.get(key);
    if (!entry || entry.total !== partCount) {
        entry = { total: partCount, parts: new Array(partCount), received: 0, createdAt: Date.now() };
        inboundChunks.set(key, entry);
        pruneInboundChunks();
    }
    if (entry.parts[partIndex] === undefined) entry.received++;
    entry.parts[partIndex] = String(chunk);
    if (entry.received === entry.total) {
        inboundChunks.delete(key);
        receiveFromLiveSide(entry.parts.join(''));
    }
});

// manual lifecycle control
maxAPI.addHandler('connect', () => connect());
maxAPI.addHandler('disconnect', () => disconnect());

// auto-start –––––––––––––––––––––––––––––––––––––––––––––––––––––––
connect();
