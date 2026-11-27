// src/lib/aerolux/airbot/toolPolicy.js
// a tool call is invoked from here, no matter the effort level
// steps: schema -> effort-level policy -> run budget -> arg
// normalisation -> explicit hard guards -> dispatch -> log

import { getToolDef } from './toolRegistry.js';
import { EFFORT_LEVELS } from './graphActionPipeline.js';

const REF_ARG_NAMES = new Set(['instanceRef', 'fromRef', 'toRef', 'wireRef', 'parentRef']);

// schema validation
function validateSchema(def, toolName, args) {
    if (!def) return `Unknown tool "${toolName}".`;
    for (const field of def.requiredArgs) {
        if (args?.[field] === undefined) return `Tool "${toolName}" is missing required argument "${field}". Required arguments: ${def.requiredArgs.join(', ')}.`;
    }
    return null;
}

// argument normalisation
// trims string refs so trailing/leading whitespace from a model's 
// output doesn't masquerade as a missing ref
function normaliseArgs(args) {
    const out = { ...args };
    for (const key of Object.keys(out)) {
        if (REF_ARG_NAMES.has(key) && typeof out[key] === 'string') out[key] = out[key].trim();
    }
    return out;
}

// explicit hard guards: defense in depth even if the registry itself
// were ever misconfigured
function checkHardGuards(def, toolName, args, effortLevel) {
    if (def.kind === 'mutate' && effortLevel === EFFORT_LEVELS.ADVISE) {
        return `Advise is read-only; "${toolName}" cannot be called.`;
    }
    if ((toolName === 'remove_node' || toolName === 'remove_wire') && effortLevel === EFFORT_LEVELS.IDEATE) {
        return `Removal is unavailable at Ideate; "${toolName}" cannot be called.`;
    }
    if (def.crossEditor && effortLevel !== EFFORT_LEVELS.AUTONOMOUS) {
        return `Cross-editor tools are Autonomous-only; "${toolName}" cannot be called.`;
    }
    if (/transport/i.test(toolName) && def.kind === 'mutate') {
        return `Transport cannot be mutated by a tool call.`;
    }
    for (const key of Object.keys(args ?? {})) {
        if (REF_ARG_NAMES.has(key) && (typeof args[key] !== 'string' || !args[key].length)) {
            return `"${key}" must be a non-empty string reference.`;
        }
    }
    return null;
}

/**
    calls a tool through the full policy pipeline. never throws. every
    failure mode is a normal {ok:false} result, logged the same as success.

@param {string} toolName
@param {Object} args
@param {{effortLevel:string, graph:Object, selection?:Object, transport?:Object, engineContext?:Object, resolveField?:Function, budget?:{checkAndConsume:(name:string)=>{ok:boolean, reason?:string}}}} ctx
@param {{record:Function}} [log]
@returns {{ok:true, result:*} | {ok:false, reason:string, issues?:Array}}
*/
export function callTool(toolName, args, ctx, log = null) {
    const def = getToolDef(toolName);

    const schemaError = validateSchema(def, toolName, args);
    if (schemaError) return logAndReturn(log, { tool: toolName, args, effortLevel: ctx.effortLevel, outcome: 'rejected', reason: schemaError });

    // effort-level policy validation
    if (!def.effortLevels.includes(ctx.effortLevel)) {
        return logAndReturn(log, { tool: toolName, args, effortLevel: ctx.effortLevel, outcome: 'rejected', reason: `"${toolName}" is not available at effort level "${ctx.effortLevel}".` });
    }

    // run budget validation
    if (ctx.budget) {
        const budgetResult = ctx.budget.checkAndConsume(toolName);
        if (!budgetResult.ok) {
            return logAndReturn(log, { tool: toolName, args, effortLevel: ctx.effortLevel, outcome: 'rejected', reason: budgetResult.reason ?? 'Run budget exceeded.' });
        }
    }

    const normalised = normaliseArgs(args);

    const guardError = checkHardGuards(def, toolName, normalised, ctx.effortLevel);
    if (guardError) return logAndReturn(log, { tool: toolName, args: normalised, effortLevel: ctx.effortLevel, outcome: 'rejected', reason: guardError });

    // dispatch (graph-authoring tools run the full pipeline inside their own handler)
    let result;
    try {
        result = def.handler(normalised, ctx);
    } catch (err) {
        return logAndReturn(log, { tool: toolName, args: normalised, effortLevel: ctx.effortLevel, outcome: 'error', reason: err?.message ?? String(err) });
    }

    if (result && result.ok === false) {
        return logAndReturn(log, { tool: toolName, args: normalised, effortLevel: ctx.effortLevel, outcome: 'rejected', reason: result.reason, issues: result.issues }, { ok: false, reason: result.reason, issues: result.issues });
    }

    return logAndReturn(log, { tool: toolName, args: normalised, effortLevel: ctx.effortLevel, outcome: 'ok', result }, { ok: true, result });
}

function logAndReturn(log, entry, returnValue) {
    log?.record(entry);
    return returnValue ?? { ok: false, reason: entry.reason };
}
