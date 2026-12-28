// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { editorialStepTypes } from '../presets';
import { fillExpressions, lookupValue, resumeWorkflow, runWorkflow } from '../runner';
import type { WorkflowStepHandler } from '../runner';
import type { WorkflowEdge, WorkflowGraph, WorkflowNode, WorkflowRun } from '../types';

const n = (id: string, type = 'task', extra: Partial<WorkflowNode> = {}): WorkflowNode => ({ id, type, x: 0, y: 0, ...extra });
const e = (from: string, to: string, extra: Partial<WorkflowEdge> = {}): WorkflowEdge => ({ id: `${from}-${to}`, from, to, ...extra });

/** A clock that moves 10 ms each time a step starts or ends, so times are predictable. */
function clock() {
  let t = 1000;
  return () => (t += 10);
}

const noWait = () => Promise.resolve();

describe('runWorkflow', () => {
  it('runs steps in order and passes values on, filling {{ }} in their settings', async () => {
    const seen: Array<Record<string, unknown>> = [];
    const graph: WorkflowGraph = {
      nodes: [
        n('start', 'trigger'),
        n('review', 'review'),
        n('mail', 'mail', { config: { to: '{{ secrets.desk }}', subject: 'Score {{ review.score }} for {{ trigger.title }}', score: '{{review.score}}', gone: '{{ nope }}' } }),
      ],
      edges: [e('start', 'review'), e('review', 'mail')],
    };
    const result = await runWorkflow(graph, {
      values: { 'trigger.title': 'Budget', secrets: { desk: 'desk@example.com' } },
      now: clock(),
      steps: {
        review: () => ({ values: { 'review.score': 72 }, summary: 'Score 72' }),
        mail: ({ config }) => {
          seen.push(config);
        },
      },
    });
    expect(result.outcome).toBe('succeeded');
    expect(seen[0]).toEqual({ to: 'desk@example.com', subject: 'Score 72 for Budget', score: 72, gone: '' });
    expect(result.run.steps.review).toMatchObject({ status: 'success', summary: 'Score 72', output: { data: { 'review.score': 72 } } });
    expect(result.run.steps.mail.logs).toEqual(['nope has no value']);
    expect(result.run.steps.start.status).toBe('success');
    expect(result.values['review.score']).toBe(72);
    expect(result.run.steps.review.startedAt).toBeLessThan(result.run.steps.mail.startedAt!);
    expect(result.run.status).toEqual({ label: 'Succeeded', tone: 'success' });
  });

  it('follows a condition’s Yes or No line, and a step after both branches runs once', async () => {
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('if', 'check'), n('yes', 'task'), n('no', 'task'), n('join', 'task')],
      edges: [e('t', 'if'), e('if', 'yes', { label: 'Yes' }), e('if', 'no', { label: 'No' }), e('yes', 'join'), e('no', 'join')],
    };
    const ran: string[] = [];
    const steps = (answer: boolean): Record<string, WorkflowStepHandler> => ({
      check: () => ({ branch: answer }),
      task: ({ node }) => {
        ran.push(node.id);
      },
    });
    const yes = await runWorkflow(graph, { steps: steps(true) });
    expect(ran).toEqual(['yes', 'join']);
    expect(yes.run.steps.no).toBeUndefined();
    expect(yes.run.edges).toEqual({ 't-if': 'taken', 'if-yes': 'taken', 'if-no': 'dead', 'yes-join': 'taken', 'no-join': 'dead' });
    ran.length = 0;
    await runWorkflow(graph, { steps: steps(false) });
    expect(ran).toEqual(['no', 'join']);
  });

  it('runs every line out of an ordinary step, and waits for both before the step they join', async () => {
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('a'), n('b'), n('b2'), n('join')],
      edges: [e('t', 'a'), e('t', 'b'), e('b', 'b2'), e('a', 'join'), e('b2', 'join')],
    };
    const ran: string[] = [];
    await runWorkflow(graph, { steps: { task: ({ node }) => void ran.push(node.id) } });
    expect(ran).toEqual(['a', 'b', 'b2', 'join']);
  });

  it('picks a line by its label, and fails without retrying when no line has it', async () => {
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('approve', 'approval'), n('pub'), n('back')],
      edges: [e('t', 'approve'), e('approve', 'pub', { label: 'Approved' }), e('approve', 'back', { label: 'Rejected' })],
    };
    const ran: string[] = [];
    const task: WorkflowStepHandler = ({ node }) => void ran.push(node.id);
    await runWorkflow(graph, { steps: { approval: () => ({ branch: 'approved' }), task } });
    expect(ran).toEqual(['pub']);
    const tries = vi.fn(() => ({ branch: 'Maybe' }));
    const bad = await runWorkflow(
      { ...graph, nodes: graph.nodes.map((x) => (x.id === 'approve' ? { ...x, onError: { retries: 3 } } : x)) },
      { steps: { approval: tries, task }, sleep: noWait },
    );
    expect(tries).toHaveBeenCalledTimes(1);
    expect(bad.outcome).toBe('failed');
    expect(bad.error).toEqual({ nodeId: 'approve', message: 'No line labelled Maybe' });
  });

  it('a condition that does not answer fails, when the step types say it is a condition', async () => {
    const graph: WorkflowGraph = {
      nodes: [n('t', 'document-submitted'), n('if', 'condition'), n('a', 'delay'), n('b', 'delay')],
      edges: [e('t', 'if'), e('if', 'a', { label: 'Yes' }), e('if', 'b', { label: 'No' })],
    };
    const result = await runWorkflow(graph, { stepTypes: editorialStepTypes, steps: { condition: () => ({}), delay: () => {} } });
    expect(result.outcome).toBe('failed');
    expect(result.error?.message).toMatch(/must answer/);
  });

  it('falls back to line order for a condition whose lines were renamed', async () => {
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('if', 'check'), n('a'), n('b')],
      edges: [e('t', 'if'), e('if', 'a', { label: 'Score high' }), e('if', 'b', { label: 'Score low' })],
    };
    const ran: string[] = [];
    await runWorkflow(graph, { steps: { check: () => ({ branch: false }), task: ({ node }) => void ran.push(node.id) } });
    expect(ran).toEqual(['b']);
  });
});

describe('when a step fails', () => {
  const chain = (onError?: WorkflowNode['onError']): WorkflowGraph => ({
    nodes: [n('t', 'trigger'), n('pub', 'publish', { onError }), n('next'), n('alert')],
    edges: [e('t', 'pub'), e('pub', 'next'), e('pub', 'alert', { onError: true, label: 'On error' })],
  });

  it('retries with the delay between tries, then carries on when a try works', async () => {
    let calls = 0;
    const sleep = vi.fn((_ms: number, _signal: AbortSignal) => Promise.resolve());
    const result = await runWorkflow(chain({ retries: 2, retryDelay: 30 }), {
      sleep,
      steps: {
        publish: ({ attempt }) => {
          calls++;
          if (attempt < 3) throw new Error(`timeout ${attempt}`);
          return { values: { 'cms.url': 'https://x' } };
        },
        task: () => {},
      },
    });
    expect(calls).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls[0][0]).toBe(30000);
    expect(result.outcome).toBe('succeeded');
    expect(result.run.steps.pub.logs).toEqual(['Try 1 of 3 failed: timeout 1', 'Try 2 of 3 failed: timeout 2']);
    expect(result.run.steps.next.status).toBe('success');
    expect(result.run.steps.alert).toBeUndefined();
  });

  it('stops the run by default', async () => {
    const ran: string[] = [];
    const result = await runWorkflow(chain(), {
      steps: { publish: () => Promise.reject(new Error('CMS down')), task: ({ node }) => void ran.push(node.id) },
    });
    expect(result.outcome).toBe('failed');
    expect(result.error).toEqual({ nodeId: 'pub', message: 'CMS down' });
    expect(result.run.steps.pub).toMatchObject({ status: 'error', logs: ['CMS down'] });
    expect(result.run.status).toEqual({ label: 'Failed', tone: 'danger' });
    expect(ran).toEqual([]);
  });

  it('carries on with the next step, or follows the error line', async () => {
    const ran: string[] = [];
    const steps = { publish: () => Promise.reject(new Error('CMS down')), task: ({ node }: { node: WorkflowNode }) => void ran.push(node.id) };
    const on = await runWorkflow(chain({ then: 'continue' }), { steps });
    expect(on.outcome).toBe('succeeded');
    expect(on.run.steps.pub).toMatchObject({ status: 'error', statusLabel: 'Failed · carried on' });
    expect(ran).toEqual(['next']);
    ran.length = 0;
    const branch = await runWorkflow(chain({ then: 'branch' }), { steps });
    expect(branch.outcome).toBe('succeeded');
    expect(ran).toEqual(['alert']);
    expect(branch.run.steps.next).toBeUndefined();
  });

  it('stops when told to follow an error line that is not there', async () => {
    const graph = chain({ then: 'branch' });
    graph.edges = graph.edges.filter((x) => !x.onError);
    const result = await runWorkflow(graph, { steps: { publish: () => Promise.reject(new Error('down')), task: () => {} } });
    expect(result.outcome).toBe('failed');
  });

  it('fails a step whose type has no handler', async () => {
    const result = await runWorkflow({ nodes: [n('t', 'trigger'), n('x', 'mystery')], edges: [e('t', 'x')] }, { steps: {} });
    expect(result.error).toEqual({ nodeId: 'x', message: 'No handler for the step type mystery' });
  });
});

describe('turned-off steps, loops and triggers', () => {
  it('passes over a turned-off step without calling its handler', async () => {
    const handler = vi.fn();
    const ran: string[] = [];
    const result = await runWorkflow(
      { nodes: [n('t', 'trigger'), n('off', 'archive', { disabled: true }), n('last')], edges: [e('t', 'off'), e('off', 'last')] },
      { steps: { archive: handler, task: ({ node }) => void ran.push(node.id) } },
    );
    expect(handler).not.toHaveBeenCalled();
    expect(result.run.steps.off).toMatchObject({ status: 'skipped', statusLabel: 'Turned off' });
    expect(ran).toEqual(['last']);
  });

  it('a turned-off condition ends its path', async () => {
    const ran: string[] = [];
    const result = await runWorkflow(
      {
        nodes: [n('t', 'document-submitted'), n('if', 'condition', { disabled: true }), n('a', 'delay'), n('b', 'delay')],
        edges: [e('t', 'if'), e('if', 'a', { label: 'Yes' }), e('if', 'b', { label: 'No' })],
      },
      { stepTypes: editorialStepTypes, steps: { delay: ({ node }) => void ran.push(node.id) } },
    );
    expect(result.outcome).toBe('succeeded');
    expect(ran).toEqual([]);
  });

  it('runs a loop again until its condition lets it out', async () => {
    // draft -> check -(No)-> fix -> check (a loop), check -(Yes)-> publish
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('check', 'check'), n('fix'), n('publish')],
      edges: [e('t', 'check'), e('check', 'publish', { label: 'Yes' }), e('check', 'fix', { label: 'No' }), e('fix', 'check', { dashed: true })],
    };
    let score = 50;
    const ran: string[] = [];
    const result = await runWorkflow(graph, {
      steps: {
        check: () => ({ branch: score >= 80, values: { score } }),
        task: ({ node }) => {
          ran.push(node.id);
          if (node.id === 'fix') score += 20;
        },
      },
    });
    expect(ran).toEqual(['fix', 'fix', 'publish']);
    expect(result.values.score).toBe(90);
    expect(result.run.steps.check.logs).toEqual(['↻ Ran again (3)']);
    expect(result.outcome).toBe('succeeded');
  });

  it('stops a loop that never ends', async () => {
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('a'), n('b')],
      edges: [e('t', 'a'), e('a', 'b'), e('b', 'a')],
    };
    const result = await runWorkflow(graph, { maxSteps: 20, steps: { task: () => {} } });
    expect(result.outcome).toBe('failed');
    expect(result.error?.message).toBe('Stopped after 20 steps: the workflow may loop forever');
  });

  it('never follows a line back into the trigger (a new submission starts a new run)', async () => {
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('changes')],
      edges: [e('t', 'changes'), e('changes', 't', { dashed: true, label: 'Resubmit' })],
    };
    const trigger = vi.fn();
    // Without step types, a line back in hides which step is the trigger: name it.
    await expect(runWorkflow(graph, { steps: { trigger, task: () => {} } })).rejects.toThrow('Pass start');
    const result = await runWorkflow(graph, { steps: { trigger, task: () => {} }, start: 't' });
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(result.outcome).toBe('succeeded');
  });

  it('finds the trigger from the step types, or needs start when several could start', async () => {
    const graph: WorkflowGraph = {
      nodes: [n('a', 'document-submitted'), n('b', 'schedule'), n('x', 'delay')],
      edges: [e('a', 'x'), e('b', 'x')],
    };
    const steps = { delay: () => {} };
    await expect(runWorkflow(graph, { stepTypes: editorialStepTypes, steps })).rejects.toThrow('Pass start: a, b can each start this workflow');
    // The other trigger's line is ruled out, so the step after both still runs.
    const result = await runWorkflow(graph, { stepTypes: editorialStepTypes, steps, start: 'b' });
    expect(result.run.steps.x.status).toBe('success');
    expect(result.run.steps.a).toBeUndefined();
    await expect(runWorkflow(graph, { steps, start: 'zz' })).rejects.toThrow('No step zz');
  });
});

describe('waiting, cancelling and updates', () => {
  const graph: WorkflowGraph = {
    nodes: [n('t', 'trigger'), n('approve', 'approval'), n('pub'), n('changes')],
    edges: [e('t', 'approve'), e('approve', 'pub', { label: 'Approved' }), e('approve', 'changes', { label: 'Changes' })],
  };

  it('pauses at a step that waits, and carries on from the kept state', async () => {
    const ran: string[] = [];
    const steps: Record<string, WorkflowStepHandler> = {
      approval: () => ({ wait: true, summary: 'Asked Priya' }),
      task: ({ node, value }) => void ran.push(`${node.id}:${String(value('approval.by'))}`),
    };
    const first = await runWorkflow(graph, { steps, now: clock() });
    expect(first.outcome).toBe('waiting');
    expect(first.waiting).toEqual(['approve']);
    expect(first.run.steps.approve).toMatchObject({ status: 'running', statusLabel: 'Waiting', summary: 'Asked Priya' });
    expect(first.run.status).toEqual({ label: 'Waiting', tone: 'info' });
    expect(ran).toEqual([]);

    // The state is plain JSON: kept in a database while the approver decides.
    const kept = JSON.parse(JSON.stringify(first.state));
    const done = await resumeWorkflow(graph, kept, 'approve', { branch: 'Approved', values: { 'approval.by': 'Priya' } }, { steps });
    expect(done.outcome).toBe('succeeded');
    expect(ran).toEqual(['pub:Priya']);
    expect(done.run.id).toBe(first.run.id);
    expect(done.run.steps.approve.status).toBe('success');
    expect(done.run.steps.approve.statusLabel).toBeUndefined();
    await expect(resumeWorkflow(graph, kept, 't', {}, { steps })).rejects.toThrow('t is not waiting');
  });

  it('cancels with the signal, and the running step gets it too', async () => {
    const controller = new AbortController();
    let stepSignal: AbortSignal | undefined;
    const result = await runWorkflow(graph, {
      signal: controller.signal,
      steps: {
        approval: ({ signal, sleep }) => {
          stepSignal = signal;
          const waiting = sleep(60_000);
          controller.abort();
          return waiting.then(() => ({ branch: 'Approved' }));
        },
        task: () => {},
      },
    });
    expect(stepSignal?.aborted).toBe(true);
    expect(result.outcome).toBe('cancelled');
    expect(result.run.steps.approve).toMatchObject({ status: 'error', statusLabel: 'Cancelled' });
    expect(result.run.status?.label).toBe('Cancelled');
  });

  it('reports each step as it starts and ends, for a live run view', async () => {
    const updates: WorkflowRun[] = [];
    await runWorkflow(graph, { steps: { approval: () => ({ branch: 'Changes' }), task: () => {} }, onUpdate: (run) => updates.push(run) });
    const states = updates.map((r) => Object.entries(r.steps).map(([id, s]) => `${id}:${s.status}`).join(' '));
    expect(states).toEqual([
      't:running',
      't:success',
      't:success approve:running',
      't:success approve:success',
      't:success approve:success changes:running',
      't:success approve:success changes:success',
    ]);
    expect(updates[0].status).toEqual({ label: 'Running', tone: 'info' });
  });
});

describe('branches side by side', () => {
  /** A promise you settle from outside, to hold a step open. */
  function gate() {
    let open!: () => void;
    const done = new Promise<void>((r) => (open = r));
    return { open, done };
  }
  const fan: WorkflowGraph = {
    nodes: [n('t', 'trigger'), n('a'), n('b'), n('c'), n('join', 'last')],
    edges: [e('t', 'a'), e('t', 'b'), e('t', 'c'), e('a', 'join'), e('b', 'join'), e('c', 'join')],
  };

  it('runs steps on different branches at the same time, then the step they join once', async () => {
    const gates = { a: gate(), b: gate(), c: gate() } as Record<string, ReturnType<typeof gate>>;
    const started: string[] = [];
    const finished: string[] = [];
    const last = vi.fn();
    const run = runWorkflow(fan, {
      steps: {
        task: async ({ node }) => {
          started.push(node.id);
          await gates[node.id].done;
          finished.push(node.id);
        },
        last,
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    // All three are under way before any has finished.
    expect(started).toEqual(['a', 'b', 'c']);
    expect(finished).toEqual([]);
    gates.c.open();
    gates.a.open();
    await new Promise((r) => setTimeout(r, 0));
    expect(last).not.toHaveBeenCalled();
    gates.b.open();
    const result = await run;
    expect(finished).toEqual(['c', 'a', 'b']);
    expect(last).toHaveBeenCalledTimes(1);
    expect(result.outcome).toBe('succeeded');
  });

  it('keeps to concurrency', async () => {
    let now = 0;
    let most = 0;
    const steps = {
      task: async ({ sleep }: { sleep: (ms: number) => Promise<void> }) => {
        now++;
        most = Math.max(most, now);
        await sleep(5);
        now--;
      },
      last: () => {},
    };
    await runWorkflow(fan, { steps, concurrency: 2 });
    expect(most).toBe(2);
    most = 0;
    await runWorkflow(fan, { steps, concurrency: 1 });
    expect(most).toBe(1);
    most = 0;
    await runWorkflow(fan, { steps });
    expect(most).toBe(3);
  });

  it('a failure stops the run: steps already running finish, no new one starts', async () => {
    const hold = gate();
    const after = vi.fn();
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('bad', 'boom'), n('slow', 'slow'), n('next', 'after')],
      edges: [e('t', 'bad'), e('t', 'slow'), e('slow', 'next')],
    };
    const run = runWorkflow(graph, {
      steps: {
        boom: () => Promise.reject(new Error('first')),
        slow: async () => {
          await hold.done;
          return { summary: 'finished anyway' };
        },
        after,
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    hold.open();
    const result = await run;
    expect(result.outcome).toBe('failed');
    expect(result.error).toEqual({ nodeId: 'bad', message: 'first' });
    expect(result.run.steps.slow).toMatchObject({ status: 'success', summary: 'finished anyway' });
    expect(after).not.toHaveBeenCalled();
  });

  it('cancelling reaches every step that is running', async () => {
    const controller = new AbortController();
    const signals: AbortSignal[] = [];
    const run = runWorkflow(fan, {
      signal: controller.signal,
      steps: {
        task: ({ signal, sleep }) => {
          signals.push(signal);
          return sleep(60_000);
        },
        last: () => {},
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    controller.abort();
    const result = await run;
    expect(signals).toHaveLength(3);
    expect(signals.every((x) => x.aborted)).toBe(true);
    expect(result.outcome).toBe('cancelled');
    expect(Object.values(result.run.steps).filter((x) => x.statusLabel === 'Cancelled')).toHaveLength(3);
  });

  it('a loop that starts again drops the result of a step still running from the time before', async () => {
    // t -> top; top -> fast -> check; top -> slow; check -(Yes)-> top (loop); check -(No)-> end; slow -> end
    const graph: WorkflowGraph = {
      nodes: [n('t', 'trigger'), n('top'), n('fast'), n('slow', 'slow'), n('check', 'check'), n('end', 'last')],
      edges: [
        e('t', 'top'),
        e('top', 'fast'),
        e('top', 'slow'),
        e('fast', 'check'),
        e('check', 'top', { label: 'Yes', dashed: true }),
        e('check', 'end', { label: 'No' }),
        e('slow', 'end'),
      ],
    };
    const holds = [gate(), gate()];
    let slowCalls = 0;
    let checks = 0;
    const end = vi.fn();
    const run = runWorkflow(graph, {
      steps: {
        task: () => {},
        slow: async () => {
          const mine = slowCalls++;
          await holds[mine].done;
          return { summary: `slow ${mine + 1}` };
        },
        check: () => ({ branch: checks++ === 0 }),
        last: end,
      },
    });
    await new Promise((r) => setTimeout(r, 10));
    // The loop has gone round once: slow started twice; let the first (stale) one finish, then the second.
    expect(slowCalls).toBe(2);
    holds[0].open();
    await new Promise((r) => setTimeout(r, 0));
    expect(end).not.toHaveBeenCalled();
    holds[1].open();
    const result = await run;
    expect(end).toHaveBeenCalledTimes(1);
    expect(result.run.steps.slow.summary).toBe('slow 2');
    expect(result.outcome).toBe('succeeded');
  });
});

describe('helpers', () => {
  it('lookupValue reads exact names first, then into nested objects', () => {
    const values = { 'review.score': 72, review: { score: 1, notes: ['a'] }, secrets: { cms: { token: 'x' } } };
    expect(lookupValue(values, 'review.score')).toBe(72);
    expect(lookupValue(values, 'review.notes')).toEqual(['a']);
    expect(lookupValue(values, 'secrets.cms.token')).toBe('x');
    expect(lookupValue(values, 'secrets.cms.nope')).toBeUndefined();
    expect(lookupValue(values, 'constructor')).toBeUndefined();
  });

  it('fillExpressions keeps whole values, joins text and walks objects and lists', () => {
    const get = (name: string) => ({ n: 3, list: [1, 2], obj: { a: 1 }, nil: null } as Record<string, unknown>)[name];
    expect(fillExpressions('{{ n }}', get)).toBe(3);
    expect(fillExpressions('{{ list }}', get)).toEqual([1, 2]);
    expect(fillExpressions('n={{n}}, obj={{ obj }}, nil={{ nil }}', get)).toBe('n=3, obj={"a":1}, nil=');
    expect(fillExpressions({ h: ['x {{ n }}'], k: 5 }, get)).toEqual({ h: ['x 3'], k: 5 });
    const missing: string[] = [];
    expect(fillExpressions('a {{ b }}', get, (x) => missing.push(x))).toBe('a ');
    expect(missing).toEqual(['b']);
  });

  it('runs on a server: the runner module touches no DOM', () => {
    expect(typeof (globalThis as { document?: unknown }).document).toBe('undefined');
  });
});
