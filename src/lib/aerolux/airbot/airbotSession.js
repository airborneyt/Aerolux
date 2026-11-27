// src/lib/aerolux/airbot/airbotSession.js
// session controller for the Airbot panels

import { runAdvise } from './adviseRunner.js';
import { setSelectionSource } from './tools/readOnlyTools.js';
import { completionNotice } from './completionNotice.js';
import { setLiveSink, clearLiveSink } from './liveStream.js';
import { runIdeate, loadIdeateCandidate, dismissIdeateCandidate } from './ideateRunner.js';
import { runFix, applyFix } from './fixRunner.js';
import { runAutonomous, commitAutonomousRun, commitAlternative } from './autonomousRunner.js';
import { AUTONOMOUS_BUDGET } from './runBudgets.js';
import { createRunCancellation } from './cancellation.js';
import { createActivityLog } from './activityLog.js';
import { effortOptions, divergenceMessage, overrideWarning, activityEntries } from './airbotViewModel.js';
import { EFFORT_LEVELS } from './graphActionPipeline.js';
import { renderCandidatePreview } from './candidateRender.js';
import { activitySignal } from './activitySignal.js';

const FIX_STATUS_MAP = { no_faults: 'completed', ready: 'completed', no_change: 'completed', unresolved: 'stopped', cancelled: 'cancelled' };

export function createAirbotSession({ deps, onChange = () => {} }) {
    const state = {
        mode: EFFORT_LEVELS.IDEATE,
        open: false,
        collapsed: false,
        boundNodeId: null,
        running: false,
        runStatus: null,
        termination: null,
        error: null,
        message: null,
        warning: null,
        overrides: {},
        advise: null,
        ideateStatus: null,
        fix: null,
        autonomous: null,
        autonomousPreview: null,
    };
    let cancellation = null;
    let log = createActivityLog();
    let lastRunId = null;

    const notify = () => onChange(snapshot());

    function options() {
        return effortOptions({ provider: deps.provider ?? 'local', eligibility: deps.eligibility ?? null, overrides: state.overrides });
    }

    function snapshot() {
        return {
            ...state,
            effortOptions: options(),
            candidates: deps.store.getIdeateBatch()?.candidates ?? [],
            batchId: deps.store.getIdeateBatch()?.batchId ?? null,
            activity: activityEntries(log.list(lastRunId ?? undefined)),
            signal: activitySignal(log.list(lastRunId ?? undefined)),
        };
    }

    function contextFor() {
        const { engineContext, resolveField } = deps.getContext();
        return { context: engineContext, resolveField };
    }

    function setMode(effort) {
        const option = options().find(o => o.effort === effort);
        if (!option) return false;
        if (!option.enabled) {
            state.message = option.reason;
            notify();
            return false;
        }
        state.mode = effort;
        state.message = null;
        notify();
        return true;
    }

    // eligibility arrives after the local model connects and after a speed check
    // it is stored on deps
    function setEligibility(eligibility) {
        deps.eligibility = eligibility ?? null;
        notify();
    }

    function setOverride(effort, on) {
        state.overrides = { ...state.overrides, [effort]: !!on };
        state.warning = on ? overrideWarning(effort) : null;
        notify();
    }

    function openFromNode(instanceId) {
        state.boundNodeId = instanceId;
        state.open = true;
        state.collapsed = false;
        notify();
    }

    // deleting the bound Airbot node closes the panel but a run in progress keeps going
    function detachNode(instanceId) {
        if (state.boundNodeId !== instanceId) return;
        state.boundNodeId = null;
        state.open = false;
        notify();
    }

    function setCollapsed(collapsed) {
        state.collapsed = !!collapsed;
        notify();
    }

    function close() {
        state.open = false;
        notify();
    }

    async function start(goal, opts = {}) {
        if (state.running) return false;
        const option = options().find(o => o.effort === state.mode);
        if (option && !option.enabled) {
            state.message = option.reason;
            notify();
            return false;
        }

        cancellation = createRunCancellation();
        log = createActivityLog();
        const unsubscribeLog = log.subscribe(() => notify());
        lastRunId = `${state.mode}_${Date.now().toString(36)}`;
        state.running = true;
        deps.sound?.('start');
        state.error = null;
        state.liveThinking = '';
        state.liveAnswer = '';
        setLiveSink({
            thinking: d => { state.liveThinking += d; notify(); },
            answer: d => { state.liveAnswer += d; notify(); },
        });
        state.message = null;
        state.runStatus = null;
        state.termination = null;
        notify();

        const { context, resolveField } = contextFor();
        const live = deps.getLive();
        setSelectionSource(deps.getSelection ?? null);
        const selection = deps.getSelection?.() ?? {};
        const common = {
            model: deps.model, capabilities: deps.capabilities, transport: deps.transport ?? {},
            engineContext: context, resolveField, activityLog: log, cancellation, runId: lastRunId,
        };

        try {
            if (state.mode === EFFORT_LEVELS.ADVISE) {
                const result = await runAdvise({ ...common, question: goal, graph: live.graph, selectedInstanceId: selection.selectedInstanceId ?? null });
                state.advise = result;
                state.runStatus = result.status;
                state.termination = result.termination;
            } else if (state.mode === EFFORT_LEVELS.IDEATE) {
                const result = await runIdeate({ ...common, goal, live, count: opts.count, store: deps.store, sampleFrame: deps.sampleFrame });
                state.ideateStatus = result.status;
                state.runStatus = result.status;
                state.termination = result.termination;
                if (result.status === 'error') state.message = 'Ideate needs a model that can call tools.';
            } else if (state.mode === EFFORT_LEVELS.FIX) {
                const result = await runFix({
                    live, context, model: deps.model, capabilities: deps.capabilities, resolveField,
                    activityLog: log, cancellation, transport: deps.transport ?? {}, runId: lastRunId, problem: goal,
                });
                state.fix = result.fix;
                state.runStatus = FIX_STATUS_MAP[result.status] ?? result.status;
                state.termination = result.status === 'unresolved' ? 'unresolved' : null;
                if (result.status === 'no_faults') state.message = 'No faults found. Describe a problem in the goal box and Fix will look for it.';
                if (result.status === 'no_change') state.message = `No change made. ${result.modelSummary ?? ''}`.trim();
                if (result.reason === 'problem_not_checked') state.message = 'Validation checked. Your described problem needs a tool-capable model to look into.';
            } else {
                const run = await runAutonomous({
                    ...common, goal, live, store: deps.store,
                    budgetLimits: opts.budgetLimits ? { ...AUTONOMOUS_BUDGET, ...opts.budgetLimits } : undefined,
                    branching: opts.branching ?? true,
                    buildGradient: deps.services?.buildGradient ?? null,
                    registerGradient: deps.services?.registerGradient ?? null,
                });
                state.autonomous = run;
                state.autonomousPreview = run.status === 'completed' ? renderCandidatePreview(run.graph, context, resolveField, { sampleFrame: deps.sampleFrame }) : null;
                state.runStatus = run.status;
                state.termination = run.termination;
            }
        } catch (err) {
            state.error = err?.message ?? String(err);
            state.runStatus = 'error';
        } finally {
            unsubscribeLog();
            clearLiveSink();
            const notice = completionNotice({
                mode: state.mode, runStatus: state.runStatus, termination: state.termination, error: state.error,
                candidates: deps.store.getIdeateBatch()?.candidates?.length ?? 0, fix: state.fix,
            });
            deps.notify?.(notice);
            deps.sound?.(notice?.kind);
            state.running = false;
            cancellation = null;
            notify();
        }
        return true;
    }

    function stop() {
        if (!state.running || !cancellation) return false;
        cancellation.cancel('user');
        state.message = 'Stopping…';
        notify();
        return true;
    }

    function loadCandidate(variationId) {
        const { context, resolveField } = contextFor();
        const result = loadIdeateCandidate({ store: deps.store, variationId, context, resolveField });
        state.message = result.ok ? 'Loaded. Undo reverts it in one step.' : divergenceMessage(result.reason, result.message);
        notify();
        return result;
    }

    function dismissCandidate(variationId) {
        const removed = dismissIdeateCandidate({ store: deps.store, variationId });
        notify();
        return removed;
    }

    function applyCurrentFix() {
        const { context, resolveField } = contextFor();
        const result = applyFix({ fix: state.fix, context, resolveField });
        if (result.ok) {
            state.fix = null;
            state.message = 'Fix applied. Undo reverts it in one step.';
        } else {
            state.message = divergenceMessage(result.reason, result.message);
        }
        notify();
        return result;
    }

    function dismissFix() {
        state.fix = null;
        notify();
    }

    function loadRun() {
        const { context, resolveField } = contextFor();
        const result = commitAutonomousRun({ run: state.autonomous, context, resolveField });
        state.message = result.ok ? 'Loaded. Undo reverts it in one step.' : divergenceMessage(result.reason, result.message);
        notify();
        return result;
    }

    function loadAlternative(forkIndex, branchIndex) {
        const { context, resolveField } = contextFor();
        const result = commitAlternative({ run: state.autonomous, forkIndex, branchIndex, context, resolveField });
        state.message = result.ok ? 'Loaded the alternative. Undo reverts it in one step.' : divergenceMessage(result.reason, result.message);
        notify();
        return result;
    }

    function dismissRun() {
        state.autonomous = null;
        state.autonomousPreview = null;
        notify();
    }

    function note(message) {
        state.message = message;
        notify();
    }

    return {
        note, snapshot, setMode, setOverride, setEligibility, openFromNode, detachNode, setCollapsed, close,
        start, stop, loadCandidate, dismissCandidate, applyCurrentFix, dismissFix, loadRun, loadAlternative, dismissRun,
    };
}
