import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply } from '../index.js';

function makeHost(options = {}) {
  const dir = realpathSync(options.dir ?? mkdtempSync(join(tmpdir(), 'atlas-host-')));
  const dataDir = options.dataDir ?? join(dir, 'atlas-data');
  const workspace = options.workspace ?? join(dir, 'workspace');
  mkdirSync(workspace, { recursive: true });
  const tools = new Map();
  const guards = [];
  const eventListeners = new Map();
  let webHandler = null;
  const subagentService = options.subagents ?? { rootOf: a => a, getProvider: () => null };
  const agent = {
    id: options.sessionId ?? 'session-root', session: {
      header: { cwd: workspace }, events: [],
      snapshotEvents() { return this.events; },
    },
  };
  const ctx = {
    get(name) {
      if (name === 'tools') return { register: def => { tools.set(def.name, def); return () => tools.delete(def.name); }, guard: fn => { guards.push(fn); return () => {}; } };
      if (name === 'workingDirectory') return { get: () => workspace };
      if (name === 'subagents') return subagentService;
      if (name === 'skills' && options.skillList) return { list: options.skillList };
      if (name === 'agents' && options.agents) return { list: () => typeof options.agents === 'function' ? options.agents(agent) : options.agents };
      if (name === 'workspaceRegistry' && options.workspaces) return { list: () => typeof options.workspaces === 'function' ? options.workspaces(workspace) : options.workspaces };
      if (name === 'modelController' && options.modelCatalog) return { catalog: async () => options.modelCatalog };
      return undefined;
    },
    effect() {},
    on(name, listener) {
      if (!eventListeners.has(name)) eventListeners.set(name, new Set());
      eventListeners.get(name).add(listener);
      return () => eventListeners.get(name)?.delete(listener);
    },
    emit(name, info) {
      for (const listener of [...(eventListeners.get(name) ?? [])]) {
        try { listener(info); } catch { /* test listener isolation */ }
      }
    },
    inject(deps, callback) {
      if (!deps.includes('webServer')) return;
      callback({
        get(name) { return name === 'webServer' ? { register(definition) { webHandler = definition.handler; return () => {}; } } : undefined; },
        effect(fn) { return fn(); },
      });
    },
  };
  const api = apply(ctx, { dataDir, allowAuthored: true, ...(options.config ?? {}) });
  const autoLeader = options.autoLeader !== false;
  const autoStaffing = options.autoStaffing !== false;
  const call = async (name, args, exec = { agent, signal: new AbortController().signal }) => {
    const def = tools.get(name);
    assert.ok(def, `tool ${name} registered`);
    if (name === 'workflow_atlas' && args?.op === 'new' && autoLeader && !api.getPendingLeader(agent.id)) {
      api.selectLeaderByUser(agent.id, options.companyId ?? 'general-delivery', options.leaderId ?? 'tech-lead');
    }
    const out = await def.execute(args, exec);
    if (name === 'workflow_atlas' && args?.op === 'classify' && out?.ok && autoStaffing) {
      const live = api.runs.get(args.run);
      api.confirmStaffingByUser(live, options.staffing ?? {});
      out.revision = live.revision;
      out.staffing = { status: 'confirmed', companyId: live.staffing.companyId, assignments: live.staffing.assignments };
    }
    return out;
  };
  const userSays = text => { agent.session.events.push({ type: 'user/message', seq: agent.session.events.length + 1, data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] } }); };
  const http = async (method, url, body) => {
    assert.ok(webHandler, 'web bridge registered');
    const req = { method, url, async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)); } };
    let status = 0, payload = '';
    const res = { writeHead(code) { status = code; }, end(text) { payload = text ?? ''; } };
    await webHandler(req, res);
    return { status, body: payload ? JSON.parse(payload) : null };
  };
  return { dir, workspace, api, tools, guards, agent, call, userSays, http, emit: (name, info) => ctx.emit(name, info) };
}

async function toClassified(h, title = 'test run', lanes = [{ id: 'ui', role: 'frontend', scope: ['src/app.js'] }], tier = 'light') {
  const created = await h.call('workflow_atlas', { op: 'new', title });
  const run = created.id;
  let r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: created.revision, goal: 'Ship a bounded change', acceptance: ['works'], constraints: [], evidence: [], outOfScope: [] });
  r = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: r.revision });
  h.userSays(r.humanConfirmation);
  r = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
  r = await h.call('workflow_atlas', { op: 'classify', run, expectedRevision: r.revision, tier, lanes });
  return { run, r };
}

function fakeSubagents(starts) {
  return {
    rootOf: a => a,
    getProvider: () => 'spawn',
    async startActivation(spec) {
      starts.push({
        label: spec.label, childId: spec.childId, cwd: spec.cwd, agentPreset: spec.agentPreset,
        hasAgentOptions: Object.hasOwn(spec, 'agentOptions'), agentOptions: spec.agentOptions,
        prompt: spec.prompt?.[0]?.text,
      });
      const planner = spec.label.startsWith('atlas-planner');
      const structured = planner
        ? { summary: 'Read the target and edit the approved file', approach: 'small scoped change', scope: ['src/app.js'], questions: [], evidence: ['inspected app.js'], tests: ['run unit tests'] }
        : { outcome: 'pass', findings: ['plan is aligned and testable'], checks: ['scope is bounded', 'tests are explicit'] };
      return {
        childId: spec.childId, name: spec.name,
        result: Promise.resolve({ output: [], structured, stopReason: 'completed' }),
        dispose: async () => {},
      };
    },
  };
}

function scriptedSubagents({ initialPlanner, followupPlanner, initialReviewer, followupReviewer }) {
  const starts = [];
  const messages = [];
  const children = new Map();
  let emitEvent = null;
  let runSequence = 0;
  const asOutput = payload => ({ output: [{ type: 'text', text: JSON.stringify(payload) }], stopReason: 'completed' });
  const kindOf = spec => spec.label.startsWith('atlas-planner') ? 'planner' : spec.label.startsWith('atlas-reviewer') ? 'reviewer' : 'worker';
  const service = {
    rootOf: a => a,
    getProvider: () => 'spawn',
    setEventSink(sink) { emitEvent = sink; },
    async startActivation(spec) {
      const kind = kindOf(spec);
      const laneId = typeof spec.label === 'string' && spec.label.includes(':') ? spec.label.slice(spec.label.indexOf(':') + 1) : null;
      starts.push({ kind, laneId, childId: spec.childId, prompt: spec.prompt?.[0]?.text });
      const info = { kind, laneId, replies: 0 };
      children.set(spec.childId, info);
      const payload = kind === 'planner' ? initialPlanner(spec, info) : kind === 'reviewer' ? initialReviewer(spec, info) : {};
      return { childId: spec.childId, name: spec.name, result: Promise.resolve(asOutput(payload)), dispose: async () => {} };
    },
    async sendMessage(sender, targetId, content, { signal }) {
      signal.throwIfAborted();
      const info = children.get(targetId);
      assert.ok(info, 'message targets a child started by this fake service');
      const prompt = content.filter(part => part.type === 'text').map(part => part.text).join('\n');
      messages.push({ childId: targetId, kind: info.kind, laneId: info.laneId, prompt });
      info.replies++;
      const payload = info.kind === 'planner'
        ? followupPlanner(prompt, info)
        : info.kind === 'reviewer'
          ? followupReviewer(prompt, info)
          : {};
      const runId = `run-${++runSequence}`;
      const base = { id: targetId, runId, parentSessionId: sender.id, provider: 'spawn', local: true };
      setTimeout(() => {
        emitEvent?.('subagent/start', base);
        emitEvent?.('subagent/end', { ...base, stopReason: 'completed', lastAssistantMessage: asOutput(payload).output });
      }, 0);
      return `message-${messages.length}`;
    },
    interrupt() {},
  };
  return {
    service, starts, messages,
    attach(host) { service.setEventSink((name, info) => host.emit(name, info)); },
  };
}

test('host tool family implements the gated workflow with readable human confirmations', async () => {
  const h = makeHost();
  try {
    assert.deepEqual([...h.tools.keys()].sort(), ['atlas_worker_read', 'atlas_worker_report', 'atlas_worker_write', 'workflow_atlas']);
    const created = await h.call('workflow_atlas', { op: 'new', title: 'Add login button' });
    assert.equal(created.ok, true);
    assert.equal(created.stage, 'align');
    assert.equal(created.company.id, 'general-delivery');
    assert.equal(created.leader.id, 'tech-lead');
    assert.equal(created.staffing.status, 'leader_selected');
    const run = created.id;
    let r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: created.revision, goal: 'Add login', acceptance: ['button visible'], constraints: ['no backend'], evidence: ['read README'], outOfScope: ['tests'] });
    assert.equal(r.ok, true);
    r = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: r.revision });
    assert.equal(r.humanConfirmation, '我确认《Add login button》这份需求简报，可以开始规划。');
    assert.equal(r.humanConfirmations.en, 'I confirm the brief for "Add login button". Start planning.');
    let denied = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    assert.equal(denied.ok, false);
    assert.match(denied.error, /has not confirmed this step/);
    h.userSays(r.humanConfirmation);
    r = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    assert.equal(r.ok, true); assert.equal(r.stage, 'branch');
    r = await h.call('workflow_atlas', { op: 'classify', run, expectedRevision: r.revision, tier: 'light', lanes: [{ id: 'ui', role: 'frontend', scope: ['src/app.js'] }] });
    assert.equal(r.ok, true);
    assert.equal(r.staffing.status, 'confirmed');
    r = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', plan: { summary: 'render a button', approach: 'edit app.js', scope: ['src/app.js'], questions: ['none'], evidence: ['index.html'], tests: ['manual'] }, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    r = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', review: { outcome: 'pass', findings: [], checks: ['scope matches'] }, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.stage, 'human_plan');
    assert.equal(r.humanConfirmation, '我批准《Add login button》的第 1 版计划，可以开始执行。');
    assert.equal(r.humanConfirmations.en, 'I approve plan v1 for "Add login button". Start execution.');
    denied = await h.call('workflow_atlas', { op: 'approve_plan', run, expectedRevision: r.revision });
    assert.equal(denied.ok, false);
    h.userSays(r.humanConfirmation);
    r = await h.call('workflow_atlas', { op: 'approve_plan', run, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error); assert.equal(r.stage, 'execute');
    const failed = await h.call('workflow_atlas', { op: 'dispatch', run, laneId: 'ui', expectedRevision: r.revision });
    assert.equal(failed.ok, false);
    assert.match(failed.error, /Subagent service is unavailable|No local subagent provider/);
    const inspected = await h.call('workflow_atlas', { op: 'inspect', run });
    assert.equal(inspected.ok, true);
    assert.equal(inspected.lanes[0].dispatch, null);
    assert.equal(inspected.lanes[0].status, 'planned');
    assert.equal(inspected.revision, r.revision, 'failed dispatch must not create a phantom revision');
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('readable confirmation is replay-safe after state changes and accepts the English variant', async () => {
  const h = makeHost();
  try {
    const created = await h.call('workflow_atlas', { op: 'new', title: '重构阅读器' });
    const run = created.id;
    let r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: created.revision, goal: '把释义改成锚定浮层', acceptance: ['不遮挡所选词'], constraints: [], evidence: [], outOfScope: [] });
    r = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: r.revision });
    assert.equal(r.humanConfirmation, '我确认《重构阅读器》这份需求简报，可以开始规划。');
    assert.equal(r.humanConfirmations.en, 'I confirm the brief for "重构阅读器". Start planning.');
    assert.doesNotMatch(JSON.stringify(r.humanConfirmations), /[a-f0-9]{16,}/, 'humans never see a digest or hash');
    let denied = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    assert.equal(denied.ok, false);
    assert.match(denied.error, /has not confirmed this step/);
    h.userSays(r.humanConfirmation);
    r = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    const firstSeq = h.api.runs.get(run).lastHumanMessageSeq;
    assert.ok(Number.isInteger(firstSeq) && firstSeq > 0);
    assert.equal(h.api.runs.get(run).approvalHistory.at(-1).messageSeq, firstSeq);
    r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: r.revision, goal: '更清楚的需求：点击单词后在词的上方或下方显示释义', acceptance: ['不遮挡所选词并支持滚动'] });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.stage, 'align');
    r = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: r.revision });
    assert.equal(r.humanConfirmation, '我确认《重构阅读器》这份需求简报，可以开始规划。');
    const beforeReplay = h.api.runs.get(run).revision;
    denied = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    assert.equal(denied.ok, false, 'the earlier confirmation message must not be reusable after the brief changed');
    assert.equal(h.api.runs.get(run).revision, beforeReplay);
    h.userSays(r.humanConfirmations.en);
    r = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    assert.ok(h.api.runs.get(run).lastHumanMessageSeq > firstSeq);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('main leader is chosen by the user before new; the run records the company and leader briefing', async () => {
  const starts = [];
  const h = makeHost({ subagents: fakeSubagents(starts), autoLeader: false, autoStaffing: false, config: { allowAuthored: false } });
  try {
    const missing = await h.call('workflow_atlas', { op: 'new', title: 'needs leader' });
    assert.equal(missing.ok, false);
    assert.match(missing.error, /user must first choose a main leader/);
    assert.equal(h.api.runs.size, 0);
    const pending = h.api.selectLeaderByUser('session-root', 'general-delivery', 'tech-lead');
    assert.equal(pending.leaderId, 'tech-lead');
    const created = await h.call('workflow_atlas', { op: 'new', title: 'led run' });
    assert.equal(created.ok, true, created.error);
    assert.equal(created.company.id, 'general-delivery');
    assert.equal(created.leader.id, 'tech-lead');
    assert.equal(created.staffing.status, 'leader_selected');
    assert.equal(created.leaderAssignment.name, 'Tech Lead');
    assert.match(created.leaderAssignment.instructions, /smallest capable set of employees/);
    assert.equal(h.api.getPendingLeader('session-root')?.leaderId, 'tech-lead', 'selection persists after new');
    const cleared = h.api.clearLeaderByUser('session-root');
    assert.equal(cleared.cleared, true);
    assert.equal(h.api.getPendingLeader('session-root'), null);
    const blocked = await h.call('workflow_atlas', { op: 'new', title: 'needs a new leader' });
    assert.equal(blocked.ok, false);
    const optionalCompany = h.api.selectLeaderByUser('session-root', { leaderId: 'ui-designer' });
    assert.equal(optionalCompany.companyId, null, 'leader can be selected without any company preset');
    const second = await h.call('workflow_atlas', { op: 'new', title: 'independent leader run' });
    assert.equal(second.ok, true, second.error);
    assert.equal(second.company, null);
    assert.equal(second.leader.id, 'ui-designer');
    assert.equal(existsSync(join(h.dataDir ?? '', 'organization.json')), false);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('HTTP bridge serves the roster and lets the user submit leader and staffing choices', async () => {
  const starts = [];
  const h = makeHost({ subagents: fakeSubagents(starts), autoLeader: false, autoStaffing: false, config: { allowAuthored: false } });
  try {
    let response = await h.http('GET', '/workflow-atlas/organization?sessionId=session-root');
    assert.equal(response.status, 200);
    assert.ok(response.body.companies.some(c => c.id === 'general-delivery'));
    assert.ok(response.body.companies.some(c => c.id === 'lean-pair'));
    assert.ok(response.body.employees.some(e => e.id === 'tech-lead' && e.instructions.includes('main workflow leader')));
    response = await h.http('POST', '/workflow-atlas/employee', { employee: { id: 'http-builder', name: 'HTTP Builder', description: 'Saved through bridge', instructions: 'Build through the bridge.', skills: ['http-skill'] } });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.employee.source, 'custom');
    assert.ok(response.body.employees.some(e => e.id === 'http-builder' && e.skills.includes('http-skill')));
    response = await h.http('POST', '/workflow-atlas/company', { company: { id: 'http-team', name: 'HTTP Team', leader: 'http-builder', employees: ['http-builder', 'tech-lead'], seats: { planner: 'http-builder', reviewer: 'tech-lead' } } });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(response.body.companies.some(c => c.id === 'http-team' && c.source === 'custom'));
    response = await h.http('GET', '/workflow-atlas/organization');
    assert.ok(response.body.companies.some(c => c.id === 'http-team'));
    response = await h.http('POST', '/workflow-atlas/company/delete', { id: 'http-team' });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.companies.some(c => c.id === 'http-team'), false);
    response = await h.http('POST', '/workflow-atlas/employee/delete', { id: 'http-builder' });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.employees.some(e => e.id === 'http-builder'), false);
    response = await h.http('POST', '/workflow-atlas/leader', { sessionId: 'session-root', companyId: 'lean-pair', leaderId: 'tech-lead' });
    assert.equal(response.status, 200);
    assert.equal(response.body.pendingLeader.companyId, 'lean-pair');
    let created = await h.call('workflow_atlas', { op: 'new', title: 'bridge run' });
    assert.equal(created.ok, true, created.error);
    assert.equal(created.company.id, 'lean-pair');
    assert.equal(created.agents.limit, 8);
    assert.equal(created.agents.maxWorkers, 2);
    const run = created.id;
    let r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: created.revision, goal: 'Use the bridge', acceptance: ['works'], constraints: [], evidence: [], outOfScope: [] });
    r = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: r.revision });
    h.userSays(r.humanConfirmation);
    r = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    r = await h.call('workflow_atlas', { op: 'classify', run, expectedRevision: r.revision, tier: 'light', lanes: [{ id: 'ui', role: 'frontend', scope: ['src/app.js'] }] });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.staffing.status, 'pending');
    assert.equal(r.staffing.assignments.ui.plannerEmployeeId, 'software-engineer');
    assert.equal(r.staffing.assignments.ui.workerEmployeeId, 'software-engineer');
    response = await h.http('GET', '/workflow-atlas/runs?sessionId=session-root');
    assert.equal(response.body[0].staffing.status, 'pending');
    const assignments = { ui: { employeeId: 'planner', skills: ['bridge-skill'], reviewerEmployeeId: 'code-reviewer', reviewerSkills: ['bridge-review-skill'] } };
    response = await h.http('POST', '/workflow-atlas/staffing', { sessionId: 'session-root', runId: run, assignments });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.staffing.status, 'confirmed');
    assert.equal(response.body.staffing.confirmedBy, 'user');
    assert.equal(response.body.run.staffing.assignments.ui.plannerEmployeeId, 'planner');
    assert.equal(response.body.run.staffing.assignments.ui.workerEmployeeId, 'planner');
    assert.equal(starts.length, 0, 'HTTP confirmation itself does not auto-spawn the next step');
    r = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: response.body.run.revision });
    assert.equal(r.ok, true, r.error);
    assert.equal(starts.length, 1);
    assert.match(starts[0].prompt, /employee "Planner" \(planner\)/);
    assert.match(starts[0].prompt, /bridge-skill/);
    response = await h.http('GET', '/workflow-atlas/history?limit=10');
    assert.equal(response.status, 200);
    const audit = response.body.runs.find(item => item.id === run);
    assert.ok(audit, 'history includes the run');
    assert.equal(audit.staffing.status, 'confirmed');
    assert.equal(audit.staffing.assignments.ui.plannerEmployeeId, 'planner');
    assert.equal(audit.staffing.assignments.ui.workerEmployeeId, 'planner');
    assert.equal(audit.assignments.length, 1);
    assert.equal(audit.assignments[0].kind, 'planner');
    assert.equal(audit.assignments[0].employee, 'planner');
    assert.deepEqual(audit.assignments[0].skills, ['bridge-skill']);
    assert.deepEqual(audit.staffingIssues, [], 'actual child matches the user-confirmed staffing');
    assert.ok(audit.approvals.some(item => item.kind === 'brief' && Number.isInteger(item.messageSeq)));
    response = await h.http('POST', '/workflow-atlas/staffing', { sessionId: 'other-session', runId: run, assignments });
    assert.equal(response.status, 403);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('organization view auto-reads local models, Skill sources and the user-relevant runtime context', async () => {
  const skillList = async ({ cwd, scope } = {}) => {
    const global = [
      { name: 'global-skill', description: 'Global helper', invocation: { modelInvocable: true, userInvocable: true }, source: 'user-dsh' },
      { name: 'user-only-skill', description: 'User only helper', invocation: { modelInvocable: false, userInvocable: true }, source: 'user-dsh' },
    ];
    const workspace = cwd ? [{ name: 'project-skill', description: 'Workspace helper', invocation: { modelInvocable: true, userInvocable: true }, source: 'project-dsh' }] : [];
    const preset = scope ? [{ name: 'agency-skill', description: 'Agent-preset helper', invocation: { modelInvocable: true, userInvocable: true }, source: 'bundled' }] : [];
    return [...global, ...preset, ...workspace];
  };
  const h = makeHost({
    skillList,
    agents: agent => [agent],
    workspaces: workspace => [{ id: 'workspace-id', title: 'Atlas Workspace', path: workspace }],
    modelCatalog: {
      default: { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' },
      routableProviders: ['deepseek-account', 'local'],
      failures: [],
      groups: [
        { id: 'deepseek-account', name: 'DeepSeek Account', models: [{ id: 'deepseek-flash', name: 'DeepSeek Flash', reasoning: { defaultEffort: 'high', efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }] } }] },
        { id: 'local', name: 'Local Provider', models: [{ id: 'llama-local', name: 'Llama Local' }] },
      ],
    },
  });
  try {
    const response = await h.http('GET', '/workflow-atlas/organization');
    assert.equal(response.status, 200);
    const skills = response.body.installedSkills;
    assert.deepEqual(skills.map(skill => skill.name), ['agency-skill', 'global-skill', 'project-skill', 'user-only-skill']);
    const project = skills.find(skill => skill.name === 'project-skill');
    assert.equal(project.source, 'project-dsh');
    assert.deepEqual(project.workspaces, ['Atlas Workspace']);
    const userOnly = skills.find(skill => skill.name === 'user-only-skill');
    assert.equal(userOnly.modelInvocable, false);
    assert.equal(userOnly.userInvocable, true);
    const catalog = response.body.modelCatalog;
    assert.equal(catalog.available, true);
    assert.deepEqual(catalog.default, { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' });
    assert.deepEqual(catalog.groups.map(group => group.id), ['deepseek-account', 'local']);
    assert.equal(catalog.groups[0].models[0].reasoning.defaultEffort, 'high');
    assert.deepEqual(catalog.groups[0].models[0].reasoning.efforts.map(effort => effort.id), ['low', 'high']);
    assert.equal(response.body.localContext.skills.total, 4);
    assert.equal(response.body.localContext.skills.modelInvocable, 3);
    assert.equal(response.body.localContext.skills.scopes, 1, 'the live agent scope contributed its preset Skills such as Agency');
    assert.equal(response.body.localContext.models.providers, 2);
    assert.equal(response.body.localContext.models.models, 2);
    assert.equal(response.body.localContext.workspaces[0].title, 'Atlas Workspace');
    assert.equal(response.body.localContext.workspaces[0].skills, 1);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('staffing pauses after classify and no child spawns until the user confirms employees and skills', async () => {
  const starts = [];
  const h = makeHost({ subagents: fakeSubagents(starts), autoStaffing: false, config: { allowAuthored: false } });
  try {
    const { run, r: classified } = await toClassified(h, 'staffed run');
    assert.equal(classified.ok, true, classified.error);
    assert.equal(classified.staffing.status, 'pending');
    assert.equal(classified.staffing.assignments.ui.plannerEmployeeId, 'planner');
    assert.equal(classified.staffing.assignments.ui.workerEmployeeId, 'frontend-developer');
    assert.equal(classified.staffing.assignments.ui.reviewerEmployeeId, 'code-reviewer');
    const rev = h.api.runs.get(run).revision;
    const blocked = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: rev });
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /Staffing is not confirmed/);
    assert.equal(starts.length, 0, 'no child may spawn while staffing is pending');
    assert.equal(h.api.runs.get(run).revision, rev);
    assert.throws(() => h.api.confirmStaffingByUser(h.api.runs.get(run), { ui: { employeeId: 'frontend-developer', reviewerEmployeeId: 'frontend-developer' } }), /independent reviewer employee/);
    const confirmed = h.api.confirmStaffingByUser(h.api.runs.get(run), { ui: { employeeId: 'ui-designer', skills: ['my-ui-skill', 'dsh-doc'], reviewerEmployeeId: 'code-reviewer', reviewerSkills: ['my-review-skill'] } });
    assert.equal(confirmed.status, 'confirmed');
    assert.equal(confirmed.confirmedBy, 'user');
    const ready = h.api.runs.get(run);
    assert.equal(ready.staffing.assignments.ui.plannerEmployeeId, 'ui-designer');
    assert.equal(ready.staffing.assignments.ui.workerEmployeeId, 'ui-designer');
    assert.deepEqual(ready.staffing.assignments.ui.plannerSkills, ['my-ui-skill', 'dsh-doc']);
    assert.deepEqual(ready.staffing.assignments.ui.workerSkills, ['my-ui-skill', 'dsh-doc']);
    let r = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: ready.revision });
    assert.equal(r.ok, true, r.error);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].agentPreset, 'standard');
    assert.match(starts[0].prompt, /employee "UI Designer" \(ui-designer\)/);
    assert.match(starts[0].prompt, /"my-ui-skill", "dsh-doc"/);
    assert.match(starts[0].prompt, /may not spawn subagents or use tools outside your grant/);
    assert.equal(r.assignments[0].employee, 'ui-designer');
    assert.equal(r.assignments[0].employeeSource, 'builtin');
    assert.deepEqual(r.assignments[0].skills, ['my-ui-skill', 'dsh-doc']);
    assert.equal(h.api.runs.get(run).spawns[0].employeeDigest.length, 64);
    r = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    assert.equal(starts.length, 2);
    assert.match(starts[1].prompt, /employee "Code Reviewer" \(code-reviewer\)/);
    assert.match(starts[1].prompt, /my-review-skill/);
    assert.equal(r.assignments[1].employee, 'code-reviewer');
    assert.deepEqual(r.assignments[1].skills, ['my-review-skill']);
    assert.equal(r.stage, 'human_plan');
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('custom employees and companies built through workflow_atlas drive leader, staffing and skills', async () => {
  const starts = [];
  const h = makeHost({ subagents: fakeSubagents(starts), autoStaffing: false, config: { allowAuthored: false } });
  try {
    let r = await h.call('workflow_atlas', { op: 'save_employee', employee: { id: 'acme-lead', name: 'Acme Lead', description: 'Our house lead', instructions: 'Lead the Acme way and keep scope tight.', skills: [] } });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.employee.source, 'custom');
    r = await h.call('workflow_atlas', { op: 'save_employee', employee: { id: 'acme-builder', name: 'Acme Builder', description: 'House builder', instructions: 'Build with the Acme component patterns.', skills: ['acme-guide'], route: { provider: 'acme-provider', model: 'acme-model', effort: 'high' } } });
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(r.employee.route, { provider: 'acme-provider', model: 'acme-model', effort: 'high' });
    r = await h.call('workflow_atlas', { op: 'save_employee', employee: { id: 'acme-reviewer', name: 'Acme Reviewer', description: 'House reviewer', instructions: 'Review against Acme risk rules.', skills: ['acme-review-checklist'] } });
    assert.equal(r.ok, true, r.error);
    r = await h.call('workflow_atlas', { op: 'save_company', company: { id: 'acme-team', name: 'Acme Team', description: 'Our own company', leader: 'acme-lead', employees: ['acme-lead', 'acme-builder', 'acme-reviewer'], seats: { planner: 'acme-builder', lead: 'acme-builder', reviewer: 'acme-reviewer', frontend: 'acme-builder', backend: 'acme-builder', module: 'acme-builder' }, budget: { maxAgents: 7, maxWorkers: 3 } } });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.company.source, 'custom');
    assert.deepEqual(r.company.budget, { maxAgents: 7, maxWorkers: 3 });
    const org = await h.call('workflow_atlas', { op: 'inspect' });
    assert.ok(org.organization.companies.some(c => c.id === 'acme-team'), 'custom company is exposed by inspect');
    assert.ok(org.organization.employees.some(e => e.id === 'acme-builder'), 'custom employee is exposed by inspect');
    h.api.selectLeaderByUser('session-root', 'acme-team', 'acme-lead');
    const created = await h.call('workflow_atlas', { op: 'new', title: 'Acme run' });
    assert.equal(created.leaderAssignment.name, 'Acme Lead');
    assert.equal(created.agents.limit, 7, 'company maxAgents applies to this run');
    assert.equal(created.agents.maxWorkers, 3, 'company maxWorkers applies to this run');
    const run = created.id;
    r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: created.revision, goal: 'Use Acme patterns', acceptance: ['follows guide'], constraints: [], evidence: [], outOfScope: [] });
    r = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: r.revision });
    h.userSays(r.humanConfirmation);
    r = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    r = await h.call('workflow_atlas', { op: 'classify', run, expectedRevision: r.revision, tier: 'light', lanes: [{ id: 'ui', role: 'frontend', scope: ['src/app.js'] }] });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.staffing.status, 'pending');
    assert.equal(r.staffing.assignments.ui.plannerEmployeeId, 'acme-builder');
    assert.equal(r.staffing.assignments.ui.workerEmployeeId, 'acme-builder');
    assert.equal(r.staffing.assignments.ui.reviewerEmployeeId, 'acme-reviewer');
    assert.deepEqual(r.staffing.assignments.ui.plannerSkills, ['acme-guide']);
    assert.deepEqual(r.staffing.assignments.ui.workerSkills, ['acme-guide']);
    assert.deepEqual(r.staffing.assignments.ui.reviewerSkills, ['acme-review-checklist']);
    h.api.confirmStaffingByUser(h.api.runs.get(run), { ui: { skills: ['acme-guide', 'my-extra-skill'] } });
    const ready = h.api.runs.get(run);
    r = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: ready.revision });
    assert.equal(r.ok, true, r.error);
    assert.match(starts[0].prompt, /Acme Builder/);
    assert.match(starts[0].prompt, /Build with the Acme component patterns/);
    assert.match(starts[0].prompt, /acme-guide/);
    assert.match(starts[0].prompt, /my-extra-skill/);
    assert.equal(r.assignments[0].employee, 'acme-builder');
    assert.equal(r.assignments[0].employeeSource, 'custom');
    assert.deepEqual(starts[0].agentOptions, { provider: 'acme-provider', model: 'acme-model', reasoningEffort: 'high' });
    assert.deepEqual(r.assignments[0].route, { provider: 'acme-provider', model: 'acme-model', effort: 'high' });
    r = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    assert.match(starts[1].prompt, /Acme Reviewer/);
    assert.match(starts[1].prompt, /acme-review-checklist/);
    assert.equal(r.assignments[1].employee, 'acme-reviewer');
    assert.equal(r.assignments[1].employeeSource, 'custom');
    assert.equal(starts[1].hasAgentOptions, false, 'reviewer without an employee route still inherits the conversation model');
    assert.match(readFileSync(join(h.dir, 'atlas-data', 'organization.json'), 'utf8'), /acme-team/);
    const stillUsed = await h.call('workflow_atlas', { op: 'delete_employee', employeeId: 'acme-builder' });
    assert.equal(stillUsed.ok, false);
    assert.match(stillUsed.error, /used by a company/);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('strict mode inherits the current model route, records spawned children and rejects self-review', async () => {
  const starts = [];
  const h = makeHost({ subagents: fakeSubagents(starts), config: { allowAuthored: false, maxAgents: 4 } });
  try {
    const { run, r: initial } = await toClassified(h, 'strict run');
    let r = initial;
    const authoredPlan = { summary: 'self plan', approach: 'main writes it', scope: ['src/app.js'], questions: [], evidence: ['README'], tests: ['unit'] };
    const rev = r.revision;
    let refused = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', plan: authoredPlan, expectedRevision: rev });
    assert.equal(refused.ok, false);
    assert.match(refused.error, /Self-authored plans are disabled/);
    assert.equal(h.api.runs.get(run).revision, rev);
    assert.equal(starts.length, 0);
    r = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: rev });
    assert.equal(r.ok, true, r.error);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].hasAgentOptions, false, 'no configured route means inherit the parent model');
    assert.equal(starts[0].agentPreset, 'standard', 'standard preset provides the skill tool and catalog');
    assert.match(starts[0].prompt, /Frontend Developer/);
    assert.doesNotMatch(starts[0].prompt, /agency-frontend-developer/, 'built-in employees never assume a third-party skill pack');
    assert.equal(r.assignments[0].employee, 'frontend-developer');
    assert.equal(r.assignments[0].employeeSource, 'builtin');
    assert.equal(r.lanes[0].planVersion, 1);
    assert.equal(r.agents.used, 1);
    assert.equal(Object.hasOwn(r.lanes[0].plan, 'contributions'), false, 'public output must be lossless JSON without undefined properties');
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
    const beforeDuplicate = r.revision;
    let duplicate = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: beforeDuplicate });
    assert.equal(duplicate.ok, false);
    assert.match(duplicate.error, /already has a current plan/);
    assert.equal(starts.length, 1, 'duplicate plan must not spawn another planner');
    assert.equal(h.api.runs.get(run).revision, beforeDuplicate);
    refused = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', review: { outcome: 'pass', findings: [], checks: ['self'] }, expectedRevision: beforeDuplicate });
    assert.equal(refused.ok, false);
    assert.match(refused.error, /Self-authored pass reviews are disabled/);
    assert.equal(starts.length, 1, 'self-review must not reach the state machine');
    assert.equal(h.api.runs.get(run).revision, beforeDuplicate);
    r = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', expectedRevision: beforeDuplicate });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.stage, 'human_plan');
    assert.equal(starts.length, 2);
    assert.match(starts[1].label, /^atlas-reviewer:/);
    assert.equal(starts[1].agentPreset, 'standard');
    assert.match(starts[1].prompt, /Code Reviewer/);
    assert.equal(r.assignments[1].employee, 'code-reviewer');
    assert.equal(r.assignments[1].employeeSource, 'builtin');
    assert.equal(r.lanes[0].review.source, 'spawned');
    assert.match(r.lanes[0].review.actor, /^atlas-reviewer:/);
    assert.equal(r.agents.used, 2);
    const reviewedRev = r.revision;
    duplicate = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', expectedRevision: reviewedRev });
    assert.equal(duplicate.ok, false);
    assert.match(duplicate.error, /already has a review/);
    assert.equal(starts.length, 2, 'duplicate review must not spawn another reviewer');
    assert.equal(h.api.runs.get(run).revision, reviewedRev);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('organization export/import validates atomically, rejects merge conflicts and replaces only custom entries', async () => {
  const h = makeHost({ autoLeader: false, autoStaffing: false });
  try {
    let r = await h.call('workflow_atlas', { op: 'save_employee', employee: { id: 'alpha', name: 'Alpha', description: 'A', instructions: 'Alpha works on the house stack.', skills: ['alpha-skill'] } });
    assert.equal(r.ok, true, r.error);
    r = await h.call('workflow_atlas', { op: 'save_employee', employee: { id: 'alpha-reviewer', name: 'Alpha Reviewer', instructions: 'Review alpha work.', skills: [] } });
    assert.equal(r.ok, true, r.error);
    r = await h.call('workflow_atlas', { op: 'save_company', company: { id: 'alpha-team', name: 'Alpha Team', leader: 'alpha', employees: ['alpha', 'alpha-reviewer'], seats: { reviewer: 'alpha-reviewer' }, budget: { maxAgents: 5 } } });
    assert.equal(r.ok, true, r.error);
    let ex = await h.http('GET', '/workflow-atlas/organization/export');
    assert.equal(ex.status, 200);
    assert.equal(ex.body.format, 'workflow-atlas-organization');
    assert.equal(ex.body.version, 1);
    assert.equal(ex.body.employees.length, 2);
    assert.equal(ex.body.companies.length, 1);
    assert.ok(ex.body.exportedAt);
    const conflict = await h.http('POST', '/workflow-atlas/organization/import', { payload: ex.body, mode: 'merge' });
    assert.equal(conflict.status, 400);
    assert.match(conflict.body.error, /conflict/);
    const invalid = { format: 'workflow-atlas-organization', version: 1, companies: [], employees: [{ id: 'gamma', name: 'Gamma', instructions: 'Valid employee', skills: [] }, { id: 'bad', name: '', instructions: '' }] };
    const rejected = await h.http('POST', '/workflow-atlas/organization/import', { payload: invalid, mode: 'merge' });
    assert.equal(rejected.status, 400);
    assert.match(rejected.body.error, /employee\.name is required|employee\.name must be/);
    let org = await h.http('GET', '/workflow-atlas/organization');
    assert.equal(org.body.employees.some(e => e.id === 'gamma'), false, 'an invalid import must not partially commit Gamma');
    assert.equal(org.body.employees.filter(e => e.source === 'custom').length, 2);
    const mergePayload = { format: 'workflow-atlas-organization', version: 1, companies: [], employees: [{ id: 'beta', name: 'Beta', description: 'B', instructions: 'Beta works on tests.', skills: ['beta-skill'] }] };
    const merged = await h.http('POST', '/workflow-atlas/organization/import', { payload: mergePayload, mode: 'merge' });
    assert.equal(merged.status, 200, JSON.stringify(merged.body));
    assert.equal(merged.body.summary.mode, 'merge');
    assert.equal(merged.body.summary.employees, 3);
    assert.equal(merged.body.employees.filter(e => e.source === 'custom').length, 3);
    const replacePayload = { format: 'workflow-atlas-organization', version: 1, employees: [{ id: 'beta', name: 'Beta', description: 'B', instructions: 'Beta works on tests.', skills: ['beta-skill'] }], companies: [{ id: 'beta-team', name: 'Beta Team', leader: 'beta', employees: ['beta', 'tech-lead', 'code-reviewer'], seats: { planner: 'beta', reviewer: 'code-reviewer' }, budget: { maxAgents: 4, maxWorkers: 2 } }] };
    const replaced = await h.http('POST', '/workflow-atlas/organization/import', { payload: replacePayload, mode: 'replace' });
    assert.equal(replaced.status, 200, JSON.stringify(replaced.body));
    assert.equal(replaced.body.summary.mode, 'replace');
    assert.equal(replaced.body.summary.employees, 1);
    assert.equal(replaced.body.summary.companies, 1);
    assert.equal(replaced.body.employees.some(e => e.id === 'alpha'), false);
    assert.equal(replaced.body.employees.some(e => e.id === 'beta'), true);
    assert.ok(replaced.body.employees.some(e => e.id === 'tech-lead' && e.source === 'builtin'), 'builtins remain available after replace');
    assert.equal(replaced.body.backupAvailable, true);
    org = await h.http('GET', '/workflow-atlas/organization');
    assert.equal(org.body.companies.some(c => c.id === 'alpha-team'), false);
    assert.equal(org.body.companies.some(c => c.id === 'beta-team' && c.source === 'custom'), true);
    const badShape = await h.http('POST', '/workflow-atlas/organization/import', { payload: { format: 'wrong', version: 1, employees: [], companies: [] }, mode: 'merge' });
    assert.equal(badShape.status, 400);
    assert.match(badShape.body.error, /Unsupported organization export format/);
    const disk = readFileSync(join(h.dir, 'atlas-data', 'organization.json'), 'utf8');
    assert.match(disk, /beta-team/);
    assert.doesNotMatch(disk, /alpha-team/);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('a built-in position can change only its default model route', async () => {
  const starts = [];
  const h = makeHost({ subagents: fakeSubagents(starts), config: { allowAuthored: false } });
  try {
    const route = { provider: 'deepseek-account', model: 'deepseek-flash', effort: 'high' };
    let r = await h.call('workflow_atlas', { op: 'save_employee', employee: { id: 'planner', route } });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.employee.source, 'builtin');
    assert.deepEqual(r.employee.route, route);
    assert.match(r.employee.instructions, /Planner/);
    const rejected = await h.call('workflow_atlas', { op: 'save_employee', employee: { id: 'planner', name: 'Hacked' } });
    assert.equal(rejected.ok, false);
    assert.match(rejected.error, /read-only/);
    const { run, r: classified } = await toClassified(h, 'model route patch');
    const planned = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: classified.revision });
    assert.equal(planned.ok, true, planned.error);
    assert.deepEqual(starts[0].agentOptions, { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' });
    assert.deepEqual(planned.assignments[0].route, route);
    const cleared = await h.call('workflow_atlas', { op: 'save_employee', employee: { id: 'planner', route: {} } });
    assert.equal(cleared.ok, true, cleared.error);
    assert.equal(cleared.employee.route, undefined);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('rollback keeps failed validation and failed child starts out of the revision log', async () => {
  const h = makeHost({ subagents: { rootOf: a => a, getProvider: () => 'spawn', startActivation: async () => { throw new Error('planner start exploded'); } }, config: { allowAuthored: false } });
  try {
    const created = await h.call('workflow_atlas', { op: 'new', title: 'rollback run' });
    const run = created.id;
    let r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: created.revision, goal: 'Try a bad preview', acceptance: [], constraints: [], evidence: [], outOfScope: [] });
    const rev = r.revision;
    let failed = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: rev });
    assert.equal(failed.ok, false);
    assert.equal(h.api.runs.get(run).revision, rev, 'invalid preview must not bump revision');
    assert.equal(h.api.runs.get(run).briefDraft, null);
    r = await h.call('workflow_atlas', { op: 'brief', run, expectedRevision: rev, acceptance: ['works'] });
    assert.equal(r.ok, true, r.error);
    r = await h.call('workflow_atlas', { op: 'preview_brief', run, expectedRevision: r.revision });
    assert.equal(r.ok, true, r.error);
    h.userSays(r.humanConfirmation);
    r = await h.call('workflow_atlas', { op: 'confirm_brief', run, expectedRevision: r.revision });
    r = await h.call('workflow_atlas', { op: 'classify', run, expectedRevision: r.revision, tier: 'light', lanes: [{ id: 'ui', role: 'frontend', scope: ['src/app.js'] }] });
    assert.equal(r.ok, true, r.error);
    const startRev = r.revision;
    failed = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: startRev });
    assert.equal(failed.ok, false);
    assert.match(failed.error, /planner start exploded/);
    const after = h.api.runs.get(run);
    assert.equal(after.revision, startRev, 'failed child start must not bump revision');
    assert.equal(after.stage, 'branch');
    assert.equal(after.lanes[0].plan, null);
    assert.equal(after.lanes[0].status, 'pending');
    assert.equal(after.spawns.length, 0);
    assert.equal((await h.call('workflow_atlas', { op: 'inspect', run })).agents.used, 0);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('a rejected planner output keeps its child identity; retry and reload reuse the same Planner', async () => {
  const fake = scriptedSubagents({
    initialPlanner: () => ({ summary: 'Invalid planner output', approach: 'none', scope: ['src/app.js'], evidence: [], tests: [] }),
    followupPlanner: () => ({ summary: 'Recovered plan', approach: 'use the existing screen', scope: ['src/app.js'], questions: [], evidence: ['src/app.js'], tests: ['manual check'] }),
    initialReviewer: () => ({ outcome: 'pass', findings: [], checks: [] }),
    followupReviewer: () => ({ outcome: 'pass', findings: [], checks: [] }),
  });
  const h = makeHost({ subagents: fake.service, autoLeader: false, config: { allowAuthored: false, maxAgents: 1 } });
  fake.attach(h);
  try {
    h.api.selectLeaderByUser('session-root', { leaderId: 'planner' });
    const { run, r } = await toClassified(h, 'attempt accounting');
    const before = r.revision;
    let failed = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: before });
    assert.equal(failed.ok, false);
    assert.match(failed.error, /Open questions must be an explicit array/);
    assert.equal(fake.starts.length, 1);
    const plannerId = fake.starts[0].childId;
    const recorded = h.api.runs.get(run);
    assert.equal(recorded.revision, before, 'invalid planner output still rolls back workflow state');
    assert.equal(recorded.spawns.length, 1, 'the child that actually started stays recorded for reuse');
    assert.equal(recorded.spawns[0].childId, plannerId);
    const inspected = await h.call('workflow_atlas', { op: 'inspect', run });
    assert.equal(inspected.agents.used, 1, 'the started child consumes one child budget slot');
    assert.equal(inspected.agents.running, 0);
    const state = JSON.parse(readFileSync(join(h.dir, 'atlas-data', 'agent-attempts.json'), 'utf8'));
    assert.equal(state.attempts[run], 1);
    assert.equal(state.threads[run]['planner:ui'].childId, plannerId);

    const reloaded = makeHost({
      dir: h.dir, dataDir: join(h.dir, 'atlas-data'), workspace: h.workspace,
      subagents: fake.service, config: { allowAuthored: false, maxAgents: 1 },
    });
    fake.attach(reloaded);
    const afterReload = await reloaded.call('workflow_atlas', { op: 'inspect', run });
    assert.equal(afterReload.ok, true, afterReload.error);
    assert.equal(afterReload.agents.used, 1, 'reload restores the same started child');
    assert.equal(afterReload.agents.running, 0);
    assert.equal(afterReload.assignments[0].childId, plannerId);
    const recovered = await reloaded.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: before });
    assert.equal(recovered.ok, true, recovered.error);
    assert.equal(fake.starts.length, 1, 'retry must not create a second Planner child');
    assert.equal(fake.messages.length, 1);
    assert.equal(fake.messages[0].childId, plannerId, 'the follow-up goes to the same durable child');
    assert.match(fake.messages[0].prompt, /Continue in the same Atlas/);
    assert.equal(recovered.lanes[0].plan.summary, 'Recovered plan');
    assert.equal(recovered.agents.used, 1, 'reusing the Planner does not spend another child slot');
    assert.equal(recovered.revision, before + 1);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('replanning and re-reviewing a lane reuse its dedicated Planner and Reviewer', async () => {
  const fake = scriptedSubagents({
    initialPlanner: () => ({ summary: 'Initial plan', approach: 'edit', scope: ['src/app.js'], questions: [], evidence: ['src/app.js'], tests: ['manual check'] }),
    followupPlanner: () => ({ summary: 'Revised plan', approach: 'edit with an accessible state', scope: ['src/app.js'], questions: [], evidence: ['src/app.js'], tests: ['manual check'] }),
    initialReviewer: () => ({ outcome: 'changes', findings: ['cover the selected state'], checks: ['scope checked'] }),
    followupReviewer: () => ({ outcome: 'pass', findings: [], checks: ['previous finding resolved'] }),
  });
  const h = makeHost({ subagents: fake.service, config: { allowAuthored: false } });
  fake.attach(h);
  try {
    const { run, r } = await toClassified(h, 'reuse lane agents');
    let out = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: r.revision });
    assert.equal(out.ok, true, out.error);
    const plannerId = out.assignments[0].childId;
    out = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', expectedRevision: out.revision });
    assert.equal(out.ok, true, out.error);
    assert.equal(out.stage, 'branch');
    assert.equal(out.lanes[0].status, 'changes-requested');
    const reviewerId = out.assignments[1].childId;
    assert.notEqual(plannerId, reviewerId);
    assert.equal(fake.starts.length, 2);
    assert.equal(fake.messages.length, 0);
    assert.equal(out.agents.used, 2);

    out = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: out.revision });
    assert.equal(out.ok, true, out.error);
    assert.equal(fake.starts.length, 2, 'revising the plan must not start another Planner');
    assert.equal(fake.messages.length, 1);
    assert.equal(fake.messages[0].childId, plannerId);
    assert.equal(fake.messages[0].kind, 'planner');
    assert.match(fake.messages[0].prompt, /cover the selected state/);
    assert.equal(out.lanes[0].planVersion, 2);
    assert.equal(out.lanes[0].plan.summary, 'Revised plan');
    assert.equal(out.assignments.length, 2);
    assert.equal(out.agents.used, 2);

    out = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', expectedRevision: out.revision });
    assert.equal(out.ok, true, out.error);
    assert.equal(fake.starts.length, 2, 're-reviewing the revised plan must not start another Reviewer');
    assert.equal(fake.messages.length, 2);
    assert.equal(fake.messages[1].childId, reviewerId);
    assert.equal(fake.messages[1].kind, 'reviewer');
    assert.match(fake.messages[1].prompt, /Revised plan/);
    assert.equal(out.stage, 'human_plan');
    assert.equal(out.lanes[0].review.outcome, 'pass');
    assert.equal(out.assignments.length, 2, 'the run records one Planner and one Reviewer for the lane');
    assert.equal(out.agents.used, 2, 'reused sessions do not spend extra child budget slots');
    assert.deepEqual(out.assignments.map(item => item.childId), [plannerId, reviewerId]);
    const live = h.api.runs.get(run);
    assert.equal(live.spawns.length, 2);
    assert.deepEqual(live.spawns.map(spawn => spawn.turns), [2, 2]);
    assert.equal(h.api.leases.size, 0, 'no child lease remains after both turns settle');
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('a Lead changes verdict can be re-integrated without invalidating a passed branch', async () => {
  const h = makeHost();
  try {
    const { run, r: initial } = await toClassified(h, 'lead review changes', [
      { id: 'ui', role: 'frontend', scope: ['src/app.js'] },
      { id: 'lead', role: 'lead', scope: ['README.md'] },
    ], 'full');
    let r = initial;
    r = await h.call('workflow_atlas', {
      op: 'plan', run, laneId: 'ui', expectedRevision: r.revision,
      plan: { summary: 'UI plan', approach: 'edit the screen', scope: ['src/app.js'], questions: [], evidence: ['src/app.js'], tests: ['manual check'] },
    });
    assert.equal(r.ok, true, r.error);
    r = await h.call('workflow_atlas', {
      op: 'review', run, laneId: 'ui', expectedRevision: r.revision,
      review: { outcome: 'pass', findings: [], checks: ['scope is bounded'] },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.stage, 'lead_review');
    const integrated = (summary) => ({
      summary, approach: 'merge contracts', scope: ['README.md'], contributions: ['ui'],
      questions: [], evidence: ['src/app.js'], tests: ['manual check'],
      contract: 'same API', risk: 'regression', cost: 'one worker', acceptance: 'accepted UI',
    });
    r = await h.call('workflow_atlas', { op: 'integrate', run, laneId: 'lead', expectedRevision: r.revision, plan: integrated('integrated v1') });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.stage, 'lead_review');
    r = await h.call('workflow_atlas', {
      op: 'review', run, laneId: 'lead', expectedRevision: r.revision,
      review: { outcome: 'changes', findings: ['missing shared failure contract'], checks: ['contracts reviewed'] },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.stage, 'branch');
    let ui = r.lanes.find(lane => lane.id === 'ui');
    let lead = r.lanes.find(lane => lane.id === 'lead');
    assert.equal(ui.status, 'planned');
    assert.equal(ui.review.outcome, 'pass', 'the passed branch keeps its independent review');
    assert.equal(lead.status, 'changes-requested');
    assert.equal(lead.review.outcome, 'changes');
    r = await h.call('workflow_atlas', { op: 'integrate', run, laneId: 'lead', expectedRevision: r.revision, plan: integrated('integrated v2') });
    assert.equal(r.ok, true, 'a Lead changes verdict must allow a fresh integration');
    assert.equal(r.stage, 'lead_review');
    lead = r.lanes.find(lane => lane.id === 'lead');
    assert.equal(lead.planVersion, 2);
    assert.equal(lead.review, null);
    r = await h.call('workflow_atlas', {
      op: 'review', run, laneId: 'lead', expectedRevision: r.revision,
      review: { outcome: 'pass', findings: [], checks: ['shared failure contract is covered'] },
    });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.stage, 'human_plan');
    assert.ok(r.approval);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});

test('agent budget blocks extra child creation before startActivation is called', async () => {
  const starts = [];
  const h = makeHost({ subagents: fakeSubagents(starts), config: { allowAuthored: false }, companyId: 'budget-team' });
  try {
    const saved = await h.call('workflow_atlas', { op: 'save_company', company: { id: 'budget-team', name: 'Budget Team', leader: 'tech-lead', employees: ['tech-lead', 'software-engineer', 'code-reviewer'], seats: { planner: 'software-engineer', lead: 'software-engineer', reviewer: 'code-reviewer', frontend: 'software-engineer', backend: 'software-engineer', module: 'software-engineer' }, budget: { maxAgents: 1, maxWorkers: 1 } } });
    assert.equal(saved.ok, true, saved.error);
    const { run, r } = await toClassified(h, 'budget run');
    assert.equal(r.ok, true, r.error);
    const planned = await h.call('workflow_atlas', { op: 'plan', run, laneId: 'ui', expectedRevision: r.revision });
    assert.equal(planned.ok, true, planned.error);
    assert.equal(starts.length, 1);
    const rev = planned.revision;
    const blocked = await h.call('workflow_atlas', { op: 'review', run, laneId: 'ui', expectedRevision: rev });
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /budget reached/);
    assert.equal(starts.length, 1);
    assert.equal(h.api.runs.get(run).revision, rev);
    assert.equal(h.api.runs.get(run).lanes[0].review, null);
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
    assert.equal(guard({ agent: child, name: 'skill', arguments: { name: 'agency-frontend-developer' } }), undefined, 'standard-preset skill loading is allowed inside the worker grant');
    assert.equal(guard({ agent: child, name: 'read_image', arguments: {} }), undefined);
    assert.ok(guard({ agent: child, name: 'read', arguments: { path: 'src/allowed.js' } }), 'generic file reading stays denied for workers; atlas_worker_read is the bounded reader');
    let w = await h.call('atlas_worker_write', { path: 'src/other.js', content: 'x', expectedSha256: null }, { agent: child });
    assert.equal(w.ok, false); assert.match(w.error, /outside approved scope/);
    w = await h.call('atlas_worker_write', { path: 'src/allowed.js', content: 'v1', expectedSha256: null }, { agent: child });
    assert.equal(w.ok, true, w.error);
    const sha1 = w.sha256;
    assert.equal(readFileSync(join(h.workspace, 'src/allowed.js'), 'utf8'), 'v1');
    w = await h.call('atlas_worker_write', { path: 'src/allowed.js', content: 'v2', expectedSha256: 'deadbeef' }, { agent: child });
    assert.equal(w.ok, false); assert.match(w.error, /Stale expectedSha256/);
    w = await h.call('atlas_worker_write', { path: 'src/allowed.js', content: 'v2', expectedSha256: sha1 }, { agent: child });
    assert.equal(w.ok, true, w.error);
    const read = await h.call('atlas_worker_read', { path: 'src/allowed.js' }, { agent: child });
    assert.equal(read.text, 'v2'); assert.equal(read.sha256, w.sha256);
    const escape = await h.call('atlas_worker_read', { path: '../outside.txt' }, { agent: child });
    assert.equal(escape.ok, false);
    const rep = await h.call('atlas_worker_report', { summary: 'edited button', changed: ['src/allowed.js'], failedChecks: [], unresolved: [] }, { agent: child });
    assert.equal(rep.ok, true);
    assert.equal(h.api.leases.get(childId).report.summary, 'edited button');
    const outsider = await h.call('atlas_worker_read', { path: 'src/allowed.js' });
    assert.equal(outsider.ok, false);
  } finally { rmSync(h.dir, { recursive: true, force: true }); }
});
