import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { apply } from '../index.js';

function makeHost() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'atlas-host-')));
  const dataDir = join(dir, 'atlas-data');
  const workspace = join(dir, 'workspace');
  mkdirSync(workspace, { recursive: true });
  const tools = new Map();
  const guards = [];
  const agent = {
    id: 'session-root', session: {
      header: { cwd: workspace },
      events: [],
      snapshotEvents() { return this.events; },
    },
  };
  const ctx = {
    get(name) {
      if (name === 'tools') return { register: def => { tools.set(def.name, def); return () => tools.delete(def.name); }, guard: fn => { guards.push(fn); return () => {}; } };
      if (name === 'workingDirectory') return { get: () => workspace };
      if (name === 'subagents') return { rootOf: a => a, getProvider: () => null };
      return undefined;
    },
    effect() {},
  };
  const api = apply(ctx, { dataDir });
  const call = async (name, args, exec = { agent, signal: new AbortController().signal }) => {
    const def = tools.get(name);
    assert.ok(def, `tool ${name} registered`);
    return def.execute(args, exec);
  };
  const userSays = text => { agent.session.events.push({ type: 'user/message', seq: agent.session.events.length + 1, data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] } }); };
  return { dir, workspace, api, tools, guards, agent, call, userSays };
}

test('host tool family implements the gated workflow and human tokens', async () => {
  const h = makeHost();
  try {
    assert.deepEqual([...h.tools.keys()].sort(), ['atlas_worker_read', 'atlas_worker_report', 'atlas_worker_write', 'workflow_atlas']);
    const created = await h.call('workflow_atlas', { op: 'new', title: 'Add login button' });
    assert.equal(created.ok, true);
    assert.equal(created.stage, 'align');
    const run = created.id;
    let r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: created.revision, goal: 'Add login', acceptance: ['button visible'], constraints: ['no backend'], evidence: ['read README'], outOfScope: ['tests'] });
    assert.equal(r.ok, true);
    r = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: r.revision });
    assert.ok(r.humanConfirmation.startsWith('[atlas-human:brief]'));
    // Model cannot confirm on the user's behalf: no user message yet.
    let denied = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    assert.equal(denied.ok, false);
    assert.match(denied.error, /has not confirmed the brief/);
    assert.equal(h.api.runs.get(run).revision, r.revision);
    h.userSays(r.humanConfirmation);
    r = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    assert.equal(r.ok, true); assert.equal(r.stage, 'branch');
    r = await h.call('workflow_atlas', { op: 'classify', run, expectedRevision: r.revision, tier: 'light', lanes: [{ id: 'ui', role: 'frontend', scope: ['src/app.js'] }] });
    assert.equal(r.ok, true);
    r = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', plan: { summary: 'render a button', approach: 'edit app.js', scope: ['src/app.js'], questions: ['none'], evidence: ['index.html'], tests: ['manual'] }, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    r = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', review: { outcome: 'pass', findings: [], checks: ['scope matches'] }, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.stage, 'human_plan');
    assert.ok(r.humanConfirmation.startsWith('[atlas-human:plan]'));
    denied = await h.call('workflow_atlas', { op: 'approve_plan', run, expectedRevision: r.revision });
    assert.equal(denied.ok, false);
    h.userSays(r.humanConfirmation);
    r = await h.call('workflow_atlas', { op: 'approve_plan', run, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error); assert.equal(r.stage, 'execute');
    // Manual dispatch cannot run because no local subagent provider is configured.
    const failed = await h.call('workflow_atlas', { op: 'dispatch', run, laneId: 'ui', expectedRevision: r.revision });
    assert.equal(failed.ok, false);
    assert.match(failed.error, /No local subagent provider|No model route for worker/);
    // The run stays consistent after failed dispatch: no phantom active dispatch.
    const inspected = await h.call('workflow_atlas', { op: 'inspect', run });
    assert.equal(inspected.ok, true);
    assert.equal(inspected.lanes[0].dispatch, null);
    assert.equal(inspected.lanes[0].status, 'returned');
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('worker guard denies tools outside grant and write stays in scope with sha checking', async () => {
  const h = makeHost();
  try {
    const created = await h.call('workflow_atlas', { op: 'new', title: 'scope test' });
    const runId = created.id;
    const lane = 'ui';
    const childId = 'atlas-worker-test';
    h.api.leases.set(childId, { kind: 'worker', childId, runId, laneId: lane, scope: ['src/allowed.js'], workspace: h.workspace, report: null, changed: new Set(), finished: false });
    const child = { id: childId, session: { header: { cwd: h.workspace } } };
    const guard = h.guards[0];
    assert.equal(guard({ agent: h.agent, name: 'bash', arguments: {} }), undefined, 'main agent unaffected');
    const denial = guard({ agent: child, name: 'bash', arguments: { command: 'rm -rf .' } });
    assert.ok(denial); assert.match(typeof denial === 'string' ? denial : denial.reason, /workers may only use atlas_worker_read/);
    assert.equal(guard({ agent: child, name: 'atlas_worker_write', arguments: {} }), undefined);
    // outside scope
    let w = await h.call('atlas_worker_write', { path: 'src/other.js', content: 'x', expectedSha256: null }, { agent: child });
    assert.equal(w.ok, false); assert.match(w.error, /outside approved scope/);
    // create inside scope
    w = await h.call('atlas_worker_write', { path: 'src/allowed.js', content: 'v1', expectedSha256: null }, { agent: child });
    assert.equal(w.ok, true, w.error);
    const sha1 = w.sha256;
    assert.equal(readFileSync(join(h.workspace, 'src/allowed.js'), 'utf8'), 'v1');
    // stale sha rejected
    w = await h.call('atlas_worker_write', { path: 'src/allowed.js', content: 'v2', expectedSha256: 'deadbeef' }, { agent: child });
    assert.equal(w.ok, false); assert.match(w.error, /Stale expectedSha256/);
    w = await h.call('atlas_worker_write', { path: 'src/allowed.js', content: 'v2', expectedSha256: sha1 }, { agent: child });
    assert.equal(w.ok, true, w.error);
    const read = await h.call('atlas_worker_read', { path: 'src/allowed.js' }, { agent: child });
    assert.equal(read.text, 'v2'); assert.equal(read.sha256, w.sha256);
    // escape attempt
    const escape = await h.call('atlas_worker_read', { path: '../outside.txt' }, { agent: child });
    assert.equal(escape.ok, false);
    const rep = await h.call('atlas_worker_report', { summary: 'edited button', changed: ['src/allowed.js'], failedChecks: [], unresolved: [] }, { agent: child });
    assert.equal(rep.ok, true);
    assert.equal(h.api.leases.get(childId).report.summary, 'edited button');
    // non-child cannot call worker tools
    const outsider = await h.call('atlas_worker_read', { path: 'src/allowed.js' });
    assert.equal(outsider.ok, false);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});
