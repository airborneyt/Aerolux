// src/lib/aerolux/airbot/airbotSession.js
// session controller for the Airbot panels

import { runAdvise, retrieveForQuestion } from './adviseRunner.js';
import { setSelectionSource } from './tools/readOnlyTools.js';
import { completionNotice } from './completionNotice.js';
import { setLiveSink, clearLiveSink } from './liveStream.js';
import { runIdeate, loadIdeateCandidate, dismissIdeateCandidate } from './ideateRunner.js';
import { runFix, applyFix } from './fixRunner.js';
import { runAutonomous, commitAutonomousRun, commitAlternative } from './autonomousRunner.js';
import { AUTONOMOUS_BUDGET } from './runBudgets.js';
import { createRunCancellation } from './cancellation.js';
import { createActivityLog } from './activityLog.js';
import { effortOptions, divergenceMessage, overrideWarning, activityEntries, EFFORT_LABEL_KEYS } from './airbotViewModel.js';
import { t } from '../../../stores/locale.svelte.js';
import { EFFORT_LEVELS } from './graphActionPipeline.js';
import { renderCandidatePreview } from './candidateRender.js';
import { activitySignal } from './activitySignal.js';
import { buildLiveContext } from './liveContext.js';
import { getDocument, loadCorpus, loadedCorpus } from './knowledge/retrieval.js';
import {
    loadHistoryFromStorage, saveHistoryToStorage, appendHistory, createHistoryId,
} from './conversation.js';
import { suggestActions, executeControlledAction, dedupeActions } from './actions.js';

const DIVERGENCE_MESSAGE_KEYS = {
    diverged: 'airbot.divergence.diverged',
    level_missing: 'airbot.divergence.level_missing',
    invalid: 'airbot.divergence.invalid',
    not_loadable: 'airbot.divergence.not_loadable',
    not_committable: 'airbot.divergence.not_committable',
    not_found: 'airbot.divergence.not_found',
    not_available: 'airbot.divergence.not_found',
    no_fix: 'airbot.divergence.no_fix',
};

const FIX_STATUS_MAP = { no_faults: 'completed', ready: 'completed', no_change: 'completed', unresolved: 'stopped', cancelled: 'cancelled' };

function resolveStorage(deps) {
    if (deps?.storage) return deps.storage;
    try {
        return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
    } catch {
        return null;
    }
}

export function createAirbotSession({ deps, onChange = () => {} }) {
    const storage = resolveStorage(deps);
    const state = {
        mode: EFFORT_LEVELS.ADVISE,
        open: false,
        collapsed: false,
        boundNodeId: null,
        running: false,
        runStatus: null,
        termination: null,
        error: null,
        message: null,
        messageKey: null,
        messageParams: null,
        messageReasonKeys: null,
        warning: null,
        warningKey: null,
        warningParams: null,
        overrides: {},
        advise: null,
        ideateStatus: null,
        fix: null,
        autonomous: null,
        autonomousPreview: null,
        runId: null,
        history: loadHistoryFromStorage(storage),
        liveContext: null,
        actions: [],
        actionStatus: {},
        docViewer: { open: false, docPath: null, heading: null },
    };
    let cancellation = null;
    let log = createActivityLog();
    let lastRunId = null;

    const notify = () => onChange(snapshot());

    function persistHistory() {
        saveHistoryToStorage(storage, state.history);
    }

    function setMessage(text, key = null, params = null, reasonKeys = null) {
        state.message = text;
        state.messageKey = key;
        state.messageParams = params;
        state.messageReasonKeys = reasonKeys;
    }

    function setResultMessage(result, okKey) {
        if (result.ok) setMessage(t(okKey), okKey);
        else setMessage(divergenceMessage(result.reason, result.message), DIVERGENCE_MESSAGE_KEYS[result.reason] ?? null);
    }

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
            setMessage(option.reason, null, null, option.reasonKeys ?? null);
            notify();
            return false;
        }
        state.mode = effort;
        setMessage(null);
        notify();
        return true;
    }

    function setEligibility(eligibility) {
        deps.eligibility = eligibility ?? null;
        notify();
    }

    function setOverride(effort, on) {
        state.overrides = { ...state.overrides, [effort]: !!on };
        state.warning = on ? overrideWarning(effort) : null;
        state.warningKey = on ? 'airbot.overrideWarning' : null;
        state.warningParams = on ? { effortKey: EFFORT_LABEL_KEYS[effort] } : null;
        notify();
    }

    function openFromNode(instanceId) {
        state.boundNodeId = instanceId;
        state.open = true;
        state.collapsed = false;
        notify();
    }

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

    function openDoc(docPath, heading = null) {
        if (!loadedCorpus()) {
            void loadCorpus().then(() => openDoc(docPath, heading)).catch(() => {});
            return false;
        }
        const doc = getDocument(docPath);
        if (!doc) return false;
        state.docViewer = { open: true, docPath: doc.path, heading: heading ?? null };
        notify();
        return true;
    }

    function closeDoc() {
        state.docViewer = { open: false, docPath: null, heading: null };
        notify();
        return true;
    }

    async function executeAction(action) {
        if (!action?.id) return { ok: false, reason: 'invalid_action' };
        if (state.actionStatus[action.id]?.pending || state.actionStatus[action.id]?.ok) {
            return state.actionStatus[action.id];
        }
        const id = action.id;
        state.actionStatus = { ...state.actionStatus, [id]: { pending: true } };
        notify();
        const result = await executeControlledAction(action, {
            confirmed: true,
            handlers: {
                openDocs: async (docPath, heading) => openDoc(docPath, heading),
                openSettings: async section => deps.openSettings?.(section) ?? false,
                openFixMode: async () => setMode(EFFORT_LEVELS.FIX),
            },
        });
        state.actionStatus = { ...state.actionStatus, [id]: { ...result, pending: false } };
        notify();
        return result;
    }

    function clearHistory() {
        state.history = [];
        persistHistory();
        notify();
        return true;
    }

    async function start(goal, opts = {}) {
        if (state.running) return false;
        const option = options().find(o => o.effort === state.mode);
        if (option && !option.enabled) {
            setMessage(option.reason, null, null, option.reasonKeys ?? null);
            notify();
            return false;
        }

        const previousHistory = state.history;
        cancellation = createRunCancellation();
        log = createActivityLog();
        const unsubscribeLog = log.subscribe(() => notify());
        lastRunId = `${state.mode}_${Date.now().toString(36)}`;
        state.runId = lastRunId;
        state.running = true;
        deps.sound?.('start');
        state.error = null;
        state.liveThinking = '';
        state.liveAnswer = '';
        state.actions = [];
        state.actionStatus = {};
        const userEntry = {
            id: createHistoryId('user'),
            role: 'user',
            text: goal,
            timestamp: Date.now(),
            mode: state.mode,
            runId: lastRunId,
        };
        state.history = appendHistory(previousHistory, userEntry);
        persistHistory();
        setLiveSink({
            thinking: d => { state.liveThinking += d; notify(); },
            answer: d => { state.liveAnswer += d; notify(); },
        });
        setMessage(null);
        state.runStatus = null;
        state.termination = null;
        notify();

        const { context, resolveField } = contextFor();
        const live = deps.getLive();
        setSelectionSource(deps.getSelection ?? null);
        const selection = deps.getSelection?.() ?? {};
        await loadCorpus();
        const knowledge = retrieveForQuestion(goal, previousHistory);
        let liveContext = null;
        try {
            if (deps.getLiveContext) liveContext = await deps.getLiveContext(live.graph);
            else {
                liveContext = buildLiveContext({
                    graph: live.graph, selection, transport: deps.transport ?? {},
                    engineContext: context, provider: deps.provider ?? null, capabilities: deps.capabilities ?? null,
                });
            }
        } catch {
            liveContext = buildLiveContext({
                graph: live.graph, selection, transport: deps.transport ?? {},
                engineContext: context, provider: deps.provider ?? null, capabilities: deps.capabilities ?? null,
            });
        }
        state.liveContext = liveContext;
        const common = {
            model: deps.model, capabilities: deps.capabilities, transport: deps.transport ?? {},
            engineContext: context, resolveField, activityLog: log, cancellation, runId: lastRunId,
            history: previousHistory, liveContext,
        };

        let assistantText = null;
        let references = [];
        let insufficient = false;
        let findings = [];
        let resultActions = [];

        try {
            if (state.mode === EFFORT_LEVELS.ADVISE) {
                const result = await runAdvise({
                    ...common, question: goal, graph: live.graph,
                    selectedInstanceId: selection.selectedInstanceId ?? null, knowledge,
                });
                state.advise = result;
                state.runStatus = result.status;
                state.termination = result.termination;
                assistantText = result.summary ?? null;
                references = result.references ?? [];
                insufficient = !!result.insufficient;
                findings = (result.findings ?? []).map(f => (typeof f === 'string' ? f : (f.message ?? f.text ?? ''))).filter(Boolean);
                resultActions = result.proposedActions ?? [];
            } else if (state.mode === EFFORT_LEVELS.IDEATE) {
                const result = await runIdeate({ ...common, goal, live, count: opts.count, store: deps.store, sampleFrame: deps.sampleFrame });
                state.ideateStatus = result.status;
                state.runStatus = result.status;
                state.termination = result.termination;
                if (result.status === 'error') {
                    setMessage(t('airbot.session.ideateNeedsTools'), 'airbot.session.ideateNeedsTools');
                    assistantText = t('airbot.session.ideateNeedsTools');
                } else if (result.status === 'completed') {
                    assistantText = t('airbot.notice.candidatesReady', { count: result.candidates?.length ?? 0 });
                }
            } else if (state.mode === EFFORT_LEVELS.FIX) {
                const result = await runFix({
                    live, context, model: deps.model, capabilities: deps.capabilities, resolveField,
                    activityLog: log, cancellation, transport: deps.transport ?? {}, runId: lastRunId,
                    problem: goal, history: previousHistory, liveContext, knowledge,
                });
                state.fix = result.fix;
                state.runStatus = FIX_STATUS_MAP[result.status] ?? result.status;
                state.termination = result.status === 'unresolved' ? 'unresolved' : null;
                if (result.status === 'no_faults') setMessage(t('airbot.session.fixNoFaults'), 'airbot.session.fixNoFaults');
                if (result.status === 'no_change') {
                    const summaryText = result.modelSummary ?? '';
                    if (summaryText) setMessage(t('airbot.session.fixNoChangeWithSummary', { summary: summaryText }), 'airbot.session.fixNoChangeWithSummary', { summary: summaryText });
                    else setMessage(t('airbot.session.fixNoChange'), 'airbot.session.fixNoChange');
                }
                if (result.reason === 'problem_not_checked') setMessage(t('airbot.session.fixProblemNotChecked'), 'airbot.session.fixProblemNotChecked');
                assistantText = result.fix?.summary?.modelSummary || result.fix?.summary?.headline || state.message || null;
                references = result.fix?.references ?? (knowledge?.confident ? knowledge.references : []);
                findings = result.fix?.validation?.issues?.filter(i => i.severity === 'error').map(i => i.message) ?? [];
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
                assistantText = run.summary || run.completion?.headline || null;
                references = knowledge?.confident ? knowledge.references : [];
            }
        } catch (err) {
            state.error = err?.message ?? String(err);
            state.runStatus = 'error';
            assistantText = state.error;
        } finally {
            unsubscribeLog();
            clearLiveSink();
            if (!assistantText) {
                assistantText = state.error
                    ?? (state.runStatus === 'cancelled' ? t('airbot.gen.stopped') : state.message)
                    ?? t('airbot.status.finished');
            }
            const effectiveKnowledge = knowledge?.confident
                ? knowledge
                : (references.length ? { confident: true, references } : knowledge);
            let suggested = suggestActions({
                question: goal, knowledge: effectiveKnowledge, findings, live: liveContext,
            });
            if (state.mode === EFFORT_LEVELS.FIX) suggested = suggested.filter(a => a.type !== 'open_fix_mode');
            const merged = dedupeActions([...resultActions, ...suggested]);
            const actions = merged.map((action, i) => ({ ...action, id: `${action.id}_${lastRunId}_${i}` }));
            state.actions = actions;

            const assistantEntry = {
                id: createHistoryId('assistant'),
                role: 'assistant',
                text: assistantText,
                timestamp: Date.now(),
                mode: state.mode,
                status: state.runStatus,
                runId: lastRunId,
                insufficient,
                references,
                actions,
                findings,
            };
            state.history = appendHistory(state.history, assistantEntry);
            persistHistory();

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
        setMessage(t('toasts.airbot.stopping'), 'toasts.airbot.stopping');
        notify();
        return true;
    }

    function loadCandidate(variationId) {
        const { context, resolveField } = contextFor();
        const result = loadIdeateCandidate({ store: deps.store, variationId, context, resolveField });
        setResultMessage(result, 'airbot.session.loadedUndo');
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
            setMessage(t('airbot.session.fixAppliedUndo'), 'airbot.session.fixAppliedUndo');
        } else {
            setMessage(divergenceMessage(result.reason, result.message), DIVERGENCE_MESSAGE_KEYS[result.reason] ?? null);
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
        setResultMessage(result, 'airbot.session.loadedUndo');
        notify();
        return result;
    }

    function loadAlternative(forkIndex, branchIndex) {
        const { context, resolveField } = contextFor();
        const result = commitAlternative({ run: state.autonomous, forkIndex, branchIndex, context, resolveField });
        setResultMessage(result, 'airbot.session.loadedAlternativeUndo');
        notify();
        return result;
    }

    function dismissRun() {
        state.autonomous = null;
        state.autonomousPreview = null;
        notify();
    }

    function note(message) {
        setMessage(message);
        notify();
    }

    return {
        note, snapshot, setMode, setOverride, setEligibility, openFromNode, detachNode, setCollapsed, close,
        openDoc, closeDoc, executeAction, clearHistory,
        start, stop, loadCandidate, dismissCandidate, applyCurrentFix, dismissFix, loadRun, loadAlternative, dismissRun,
    };
}
