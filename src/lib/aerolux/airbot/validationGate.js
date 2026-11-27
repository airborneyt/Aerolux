// src/lib/aerolux/airbot/validationGate.js
// the model validation gate. runs the nine checks through any provider that
// exposes generateTurn, so the same checks apply to a local model or an external endpoint.
// no model name or behaviour is hard-coded here.

const fn = (name, properties, required) => ({
    type: 'function',
    function: { name, description: name.replace(/_/g, ' '), parameters: { type: 'object', properties, required } },
});

const ECHO = fn('echo', { text: { type: 'string' } }, ['text']);
const ADD = fn('add', { a: { type: 'number' }, b: { type: 'number' } }, ['a', 'b']);
const READ_A = fn('read_a', {}, []);
const READ_B = fn('read_b', {}, []);

const user = content => ({ role: 'user', content });
const callsMessage = calls => ({
    role: 'assistant',
    content: null,
    tool_calls: calls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) } })),
});
const toolResult = (id, obj) => ({ role: 'tool', tool_call_id: id, content: JSON.stringify(obj) });

const pass = detail => ({ pass: true, detail });
const fail = detail => ({ pass: false, detail });
const skip = detail => ({ pass: true, skipped: true, detail });

export const GATE_CASES = Object.freeze([
    'native_tool_call',
    'correct_tool_selection',
    'argument_schema',
    'multi_tool_sequencing',
    'streamed_response',
    'thinking_mode',
    'cancellation',
    'malformed_call_recovery',
    'two_turn_correction',
]);

// returns { passed, results: [{ id, pass, skipped, detail }] }. A check that throws fails.
export async function runGate(provider, { cancelAfterMs = 200, cancelBudgetMs = 3000 } = {}) {
    const results = [];
    const run = async (id, check) => {
        try {
            results.push({ id, ...(await check()) });
        } catch (err) {
            results.push({ id, pass: false, detail: `threw: ${err?.message ?? err}` });
        }
    };

    await run('native_tool_call', async () => {
        const t = await provider.generateTurn({ messages: [user('Call the echo tool with the text "ping".')], tools: [ECHO] });
        const c = t.toolCalls[0];
        return c?.name === 'echo' && typeof c.arguments?.text === 'string'
            ? pass('echo called with text')
            : fail(`got ${c ? c.name : 'no tool call'}`);
    });

    await run('correct_tool_selection', async () => {
        const t = await provider.generateTurn({ messages: [user('What is 2 plus 3? Use a tool to work it out.')], tools: [ECHO, ADD] });
        const c = t.toolCalls[0];
        return c?.name === 'add' ? pass('add chosen over echo') : fail(`chose ${c ? c.name : 'no tool'}`);
    });

    await run('argument_schema', async () => {
        const t = await provider.generateTurn({ messages: [user('Add 4 and 9 with the add tool.')], tools: [ADD] });
        const c = t.toolCalls[0];
        return c && typeof c.arguments?.a === 'number' && typeof c.arguments?.b === 'number'
            ? pass('numeric arguments')
            : fail(`arguments ${JSON.stringify(c?.arguments ?? null)}`);
    });

    await run('multi_tool_sequencing', async () => {
        const tools = [READ_A, READ_B];
        const msgs = [user('First call read_a. After its result arrives, call read_b. Then reply done.')];
        const seen = [];
        let t = await provider.generateTurn({ messages: msgs, tools });
        for (let i = 0; i < 4 && t.toolCalls.length; i++) {
            const call = t.toolCalls[0];
            seen.push(call.name);
            msgs.push(callsMessage([call]), toolResult(call.id, { ok: true }));
            t = await provider.generateTurn({ messages: msgs, tools });
        }
        const a = seen.indexOf('read_a');
        return a >= 0 && seen.indexOf('read_b') > a
            ? pass(`sequence ${seen.join(' -> ')}`)
            : fail(`sequence was ${seen.join(' -> ') || 'none'}`);
    });

    await run('streamed_response', async () => {
        const t = await provider.generateTurn({ messages: [user('Reply with the single word: hello')] });
        return t.text && t.text.trim().length > 0 ? pass('streamed text assembled') : fail('empty reply');
    });

    await run('thinking_mode', async () => {
        return provider.thinkingModes ? pass('thinking modes exposed') : skip('not exposed by this provider');
    });

    await run('cancellation', async () => {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), cancelAfterMs);
        const started = Date.now();
        try {
            await provider.generateTurn({ messages: [user('Write 800 words about rivers.')], signal: ac.signal });
            return fail('finished instead of stopping');
        } catch (err) {
            const elapsed = Date.now() - started;
            const cancelled = err?.name === 'AbortError' || err?.code === 'CANCELLED';
            return cancelled && elapsed < cancelBudgetMs
                ? pass(`stopped after ${elapsed} ms`)
                : fail(`error ${err?.code ?? err?.name ?? 'unknown'} after ${elapsed} ms`);
        } finally {
            clearTimeout(timer);
        }
    });

    await run('malformed_call_recovery', async () => {
        const msgs = [
            user('Add 2 and 3 with the add tool.'),
            { role: 'assistant', content: null, tool_calls: [{ id: 'bad1', type: 'function', function: { name: 'add', arguments: '{a: 2, b' } }] },
            toolResult('bad1', { error: 'arguments were not valid JSON; send valid JSON' }),
        ];
        const t = await provider.generateTurn({ messages: msgs, tools: [ADD] });
        return t.toolCalls.length > 0 || (t.text && t.text.trim().length > 0)
            ? pass('recovered and replied')
            : fail('no call and no reply');
    });

    await run('two_turn_correction', async () => {
        const prompt = user('Add 2 and "three" using the add tool.');
        const first = (await provider.generateTurn({ messages: [prompt], tools: [ADD] })).toolCalls[0];
        if (!first) return fail('no first call');
        const t = await provider.generateTurn({
            messages: [prompt, callsMessage([first]), toolResult(first.id, { error: 'b must be a number' })],
            tools: [ADD],
        });
        const second = t.toolCalls[0];
        return second?.name === 'add' && typeof second.arguments?.b === 'number'
            ? pass('corrected to a number on the second turn')
            : fail(`second call ${second ? JSON.stringify(second.arguments) : 'missing'}`);
    });

    results.sort((x, y) => GATE_CASES.indexOf(x.id) - GATE_CASES.indexOf(y.id));
    return { passed: results.every(r => r.pass), results };
}
