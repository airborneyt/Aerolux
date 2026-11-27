// src/lib/aerolux/airbot/liveStream.js
// live thinking and answer text for the run in progress. the owner session sets a sink for
// the run, adapters push deltas into it, and the sink is cleared when the run ends

let sink = null;
export function setLiveSink(next) { sink = next; }
export function clearLiveSink() { sink = null; }
export function emitThinking(delta) { sink?.thinking?.(delta); }
export function emitAnswer(delta) { sink?.answer?.(delta); }
