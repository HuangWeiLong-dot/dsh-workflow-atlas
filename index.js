/**
 * Workflow Atlas — a DSH Host plugin implementing the stage-gated
 * Manager–Planner–Worker workflow.
 *
 * Layers:
 *   - src/atlas.js : pure, dependency-free state machine (stages, digests, gates)
 *   - index.js     : DSH Host adapter (tools, guard, subagents, persistence)
 *   - client.js    : composer dock status bar
 *
 * Cooperative gate only: it governs this plugin's own children and workflow
 * operations. It is not an OS sandbox, identity proof, or approval by a model.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import * as A from './src/atlas.js';

export const name = 'workflow-atlas';
export const inject = ['tools'];

const DENY = 'ATLAS_GATE';
const MAX_WORKER_FILE = 256 * 1024;
const PLANNER_ALLOW = new Set(['read', 'glob', 'grep', 'atlas_worker_read', 'atlas_worker_report']);
const WORKER_ALLOW = new Set(['atlas_worker_read', 'atlas_worker_write', 'atlas_worker_report']);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const now = () => new Date().toISOString();
const display = value => typeof value === 'string' ? value : JSON.stringify(value);

const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['summary', 'scope', 'questions', 'evidence', 'tests'],
  properties: {
    summary: { type: 'string' }, approach: { type: 'string' },
    scope: { type: 'array', items: { type: 'string' } },
    questions: { type: 'array', items: { type: 'string' } },
    evidence: { type: 'array', items: { type: 'string' } },
    tests: { type: 'array', items: { type: 'string' } },
    contributions: { type: 'array', items: { type: 'string' } },
    dependencies: { type: 'array', items: { type: 'string' } },
    contract: { type: 'string' }, risk: { type: 'string' }, cost: { type: 'string' }, acceptance: { type: 'string' },
  },
};
const REVIEW_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['outcome', 'findings', 'checks'],
  properties: {
    outcome: { type: 'string', enum: ['pass', 'changes'] },
    findings: { type: 'array', items: { type: 'string' } },
    checks: { type: 'array', items: { type: 'string' } },
  },
};

export function apply(ctx, rawConfig = {}) {
  const config = { dataDir: '', provider: '', route: null, roles: {}, timeoutMs: 300000, maxWorkers: 6, ...rawConfig };
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh');
  const dataDir = resolve(config.dataDir || join(dshHome, 'workflow-atlas'));
  const runsDir = join(dataDir, 'runs');
  mkdirSync(runsDir, { recursive: true });
  const ledgerDir = join(dataDir, 'ledger');
  mkdirSync(ledgerDir, { recursive: true });

  const tools = ctx.get('tools');
  const leases = new Map();      // childId -> lease (active children only)
  const runs = new Map();        // runId -> run record
  let disposed = false;

  // ---- persistence -------------------------------------------------------
  for (const file of readdirSync(runsDir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const run = JSON.parse(readFileSync(join(runsDir, file), 'utf8'));
      if (run?.format === 1 && typeof run.id === 'string') {
        for (const lane of run.lanes ?? []) {
          if (lane.dispatch?.active) { lane.dispatch.active = false; lane.status = 'returned'; }
        }
        runs.set(run.id, run);
      }
    } catch { /* ignore corrupt run files; they stay on disk for inspection */ }
  }
  function persist(run) {
    A.saveRun(dataDir, run);
  }
  function getRun(id) {
    if (typeof id !== 'string' || !runs.has(id)) throw new Error(`Unknown run: ${String(id)}. Call workflow_atlas with op "inspect" to list runs.`);
    return runs.get(id);
  }
  function ledger(event) {
    try { writeFileSync(join(ledgerDir, `${now().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.json`), JSON.stringify({ at: now(), ...event }, null, 2) + '\n', 'utf8'); } catch { /* ledger is best effort */ }
  }

  // ---- context helpers ---------------------------------------------------
  const subagents = () => ctx.get('subagents');
  const rootOf = agent => { try { return subagents()?.rootOf?.(agent)?.id ?? agent?.id; } catch { return agent?.id; } };
  function workspaceOf(agent) {
    const cwd = ctx.get('workingDirectory')?.get?.(agent.session) ?? agent.session?.header?.cwd;
    if (!cwd || !isAbsolute(cwd)) throw new Error('Select an absolute working directory for this conversation first.');
    return resolve(cwd);
  }
  function requireMain(exec, run) {
    if (!exec?.agent) throw new Error('This operation requires a live conversation.');
    const root = rootOf(exec.agent);
    if (root !== run.rootId || exec.agent.id !== run.rootId) throw new Error('Only the main conversation that owns this run may perform this operation.');
    if (leases.has(exec.agent.id)) throw new Error('Delegated children cannot operate the workflow.');
  }
  function userSaid(exec, token) {
    const events = exec?.agent?.session?.snapshotEvents?.() ?? [];
    return events.some(e => e?.type === 'user/message' && e.data?.source?.kind === 'user' &&
      Array.isArray(e.data?.content) && e.data.content.some(b => b?.type === 'text' && typeof b.text === 'string' && b.text.includes(token)));
  }
  function briefDigest(draft) {
    const { goal, acceptance, constraints, evidence, outOfScope } = draft;
    return sha256(JSON.stringify({ goal, acceptance, constraints, evidence, outOfScope }));
  }
  function routeFor(lane, role) {
    const base = config.route ?? {};
    const byRole = config.roles?.[role] ?? {};
    const assign = lane?.assign ?? {};
    const provider = assign.provider ?? byRole.provider ?? base.provider;
    const model = assign.model ?? byRole.model ?? base.model;
    const effort = assign.effort ?? byRole.effort ?? base.effort;
    if (!provider || !model) throw new Error(`No model route for ${role}. Configure route {provider, model} in plugin settings, or lane.assign, or use the manual "plan"/"review" input with your own authored JSON.`);
    return { provider, model, ...(effort ? { effort } : {}) };
  }
  function pickProvider() {
    const subs = subagents();
    if (!subs?.getProvider) return null;
    for (const candidate of [config.provider, 'spawn', 'local', 'in-process', 'spawn-in-process'].filter(Boolean)) {
      try { if (subs.getProvider(candidate)) return candidate; } catch { /* try next */ }
    }
    return null;
  }

  // ---- child spawning ----------------------------------------------------
  async function spawnChild(exec, { kind, laneId, run, role, route, prompt, schema, timeoutMs }) {
    const subs = subagents();
    if (!subs?.startActivation) throw new Error('Subagent service is unavailable in this DSH composition.');
    const provider = pickProvider();
    if (!provider) throw new Error('No local subagent provider found. Enable the in-process subagent provider or set the plugin "provider" setting.');
    const childId = `atlas-${kind}-${randomUUID().slice(0, 18)}`;
    const lease = {
      childId, kind, runId: run.id, laneId: laneId ?? null, rootId: run.rootId,
      workspace: run.workspace, scope: kind === 'worker' ? [] : null,
      startedAt: now(), report: null, changed: new Set(), finished: false,
    };
    if (kind === 'worker') {
      const lane = run.lanes.find(l => l.id === laneId);
      lease.scope = lane?.dispatch?.scope ?? [];
    }
    // Register the lease BEFORE creating the child so the guard sees it from the first tool call.
    leases.set(childId, lease);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Atlas child timed out')), Math.max(1000, timeoutMs ?? config.timeoutMs));
    const signal = exec.signal ? AbortSignal.any([exec.signal, controller.signal]) : controller.signal;
    let activation;
    try {
      activation = await subs.startActivation({
        provider, childId,
        label: `atlas-${kind}${laneId ? `:${laneId}` : ''}`.slice(0, 60),
        name: `atlas-${kind}-${randomUUID().slice(0, 6)}`,
        prompt: [{ type: 'text', text: prompt }],
        parent: exec.agent, signal, delivery: 'caller', cwd: run.workspace,
        agentPreset: 'minimal',
        agentOptions: { provider: route.provider, model: route.model, ...(route.effort ? { reasoningEffort: route.effort } : {}) },
        outputSchema: schema, maxDepth: 0,
      });
    } catch (error) {
      leases.delete(childId);
      clearTimeout(timer);
      throw new Error(`Could not start ${role}: ${error?.message ?? String(error)}`);
    }
    lease.activation = activation;
    try {
      const result = await activation.result;
      lease.finished = true;
      return { childId, lease, result };
    } finally {
      clearTimeout(timer);
      leases.delete(childId);
      try { await activation.dispose?.(); } catch { /* result already settled */ }
    }
  }

  // ---- tools.guard: confinement for our children only --------------------
  if (typeof tools.guard === 'function') {
    tools.guard(exec => {
      const lease = leases.get(exec.agent?.id);
      if (!lease) return undefined;
      if (disposed) return { reason: `${DENY}: plugin is unloading; child work is suspended.`, info: { name: 'AtlasGate', code: 'ATLAS_UNLOAD' } };
      if (lease.kind === 'planner' || lease.kind === 'reviewer') {
        if (!PLANNER_ALLOW.has(exec.name)) return { reason: `${DENY}: ${lease.kind} children are read-only; tool "${exec.name}" is not allowed. Return your structured JSON result now.`, info: { name: 'AtlasGate', code: 'ATLAS_READONLY' } };
        if (exec.name === 'read') {
          const target = exec.arguments?.path ?? exec.arguments?.file_path;
          if (typeof target === 'string') {
            const abs = isAbsolute(target) ? resolve(target) : resolve(lease.workspace, target);
            const rel = relative(realpathSync(lease.workspace), existsSync(abs) ? realpathSync(abs) : abs);
            if (rel.startsWith('..') || isAbsolute(rel)) return { reason: `${DENY}: planner read is limited to the run workspace.`, info: { name: 'AtlasGate', code: 'ATLAS_SCOPE' } };
          }
        }
        return undefined;
      }
      if (lease.kind === 'worker') {
        if (!WORKER_ALLOW.has(exec.name)) return { reason: `${DENY}: workers may only use atlas_worker_read, atlas_worker_write and atlas_worker_report. Tool "${exec.name}" is not granted.`, info: { name: 'AtlasGate', code: 'ATLAS_TOOL' } };
        return undefined;
      }
      return undefined;
    });
  }

  // ---- worker tool implementations ---------------------------------------
  const textOutput = { schema: { type: 'object' }, render: (_args, value) => [{ type: 'text', text: display(value) }] };
  function registerTool(definition) {
    const off = tools.register(definition);
    if (typeof off === 'function') ctx.effect?.(() => off, `workflow-atlas:${definition.name}`) ?? off;
    return off;
  }
  function workerLease(exec, kinds) {
    const lease = leases.get(exec.agent?.id);
    if (!lease || !kinds.includes(lease.kind)) throw new Error('Reserved for an active Atlas delegated child.');
    return lease;
  }
  function safeRead(run, rel) {
    const rootReal = realpathSync(run.workspace);
    const normalized = A.normalizePath(rel);
    const abs = resolve(rootReal, normalized);
    if (!existsSync(abs)) return { missing: true };
    const real = realpathSync(abs);
    if (real !== rootReal && !real.startsWith(rootReal + sep)) throw new Error('Resolved file escapes the workspace.');
    const info = statSync(real);
    if (!info.isFile()) throw new Error('A regular file is required: ' + normalized);
    if (info.size > MAX_WORKER_FILE) throw new Error(`File exceeds ${MAX_WORKER_FILE} bytes: ${normalized}`);
    return { path: normalized, abs: real, raw: readFileSync(real) };
  }

  registerTool({
    name: 'atlas_worker_read',
    description: 'Read a UTF-8 file inside your delegated scope (or the run workspace for a read-only planner). Returns full text and sha256; write edits must pass this sha256 to atlas_worker_write.',
    parameters: { type: 'object', properties: { path: { type: 'string', description: 'Workspace-relative path' }, run: { type: 'string', description: 'Run id (optional for children; defaults to the leased run)' } }, required: ['path'] },
    output: textOutput,
    execute: async (args, exec) => {
      try {
        const lease = workerLease(exec, ['worker', 'planner', 'reviewer']);
        const run = getRun(lease.runId);
        if (args.run !== undefined && args.run !== lease.runId) throw new Error('Run id does not match this delegation.');
        const rel = A.normalizePath(args.path);
        if (lease.kind === 'worker' && !A.within(rel, lease.scope, true)) throw new Error(`Path is outside the dispatched scope: ${JSON.stringify(lease.scope)}`);
        const found = safeRead(run, rel);
        if (found.missing) return { ok: true, path: rel, exists: false, sha256: null, text: '' };
        let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(found.raw); } catch { throw new Error('Only valid UTF-8 files are supported.'); }
        return { ok: true, path: rel, exists: true, bytes: found.raw.length, sha256: sha256(found.raw), text };
      } catch (e) { return { ok: false, error: e.message }; }
    },
  });

  registerTool({
    name: 'atlas_worker_write',
    description: 'Create or replace one UTF-8 file inside the exact dispatched write scope. expectedSha256 must be the fresh sha256 from atlas_worker_read, or null when creating a new file. Text is capped at 256 KiB. No shell or delete.',
    parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' }, expectedSha256: { type: ['string', 'null'] }, run: { type: 'string' } }, required: ['path', 'content', 'expectedSha256'] },
    output: textOutput,
    execute: async (args, exec) => {
      try {
        const lease = workerLease(exec, ['worker']);
        const run = getRun(lease.runId);
        if (args.run !== undefined && args.run !== lease.runId) throw new Error('Run id does not match this delegation.');
        const rel = A.normalizePath(args.path);
        if (!A.within(rel, lease.scope, true)) throw new Error(`Write outside approved scope: ${rel}`);
        if (typeof args.content !== 'string') throw new Error('content must be a string');
        const bytes = Buffer.from(args.content, 'utf8');
        if (bytes.length > MAX_WORKER_FILE) throw new Error(`Write exceeds ${MAX_WORKER_FILE} bytes.`);
        const rootReal = realpathSync(run.workspace);
        const abs = resolve(rootReal, rel);
        // Verify the nearest existing ancestor is inside the workspace and is not a symlink escape.
        let probe = abs; while (!existsSync(probe)) probe = dirname(probe);
        const realAncestor = realpathSync(probe);
        if (realAncestor !== rootReal && !realAncestor.startsWith(rootReal + sep)) throw new Error('Target escapes the workspace.');
        if (existsSync(abs)) {
          const info = statSync(abs);
          if (info.isSymbolicLink?.() || info.isDirectory()) throw new Error('Target must be a regular file.');
          const real = realpathSync(abs);
          if (!real.startsWith(rootReal + sep)) throw new Error('Target escapes the workspace.');
          const current = readFileSync(real);
          const currentSha = sha256(current);
          if (typeof args.expectedSha256 !== 'string' || currentSha !== args.expectedSha256) throw new Error('Stale expectedSha256: read the file again before writing.');
        } else if (args.expectedSha256 !== null) {
          throw new Error('expectedSha256 must be null when creating a new file.');
        }
        mkdirSync(dirname(abs), { recursive: true });
        const tmp = `${abs}.atlas-${randomUUID().slice(0, 8)}.tmp`;
        writeFileSync(tmp, bytes);
        renameSync(tmp, abs);
        lease.changed.add(rel);
        return { ok: true, path: rel, sha256: sha256(bytes), bytes: bytes.length };
      } catch (e) { return { ok: false, error: e.message }; }
    },
  });

  function normalizeReport(input) {
    if (!input || typeof input !== 'object') throw new Error('report object is required');
    const summary = typeof input.summary === 'string' ? input.summary.trim() : '';
    if (!summary) throw new Error('report.summary is required');
    return A.normalizeReport
      ? A.normalizeReport(input)
      : { summary, changed: Array.isArray(input.changed) ? input.changed.map(String) : [], failedChecks: Array.isArray(input.failedChecks) ? input.failedChecks.map(String) : [], unresolved: Array.isArray(input.unresolved) ? input.unresolved.map(String) : [] };
  }
  function submitReport(exec, input) {
    const lease = workerLease(exec, ['worker']);
    const report = normalizeReport(input);
    lease.report = report;
    return { ok: true, received: true, note: 'Report recorded. End your turn now; the Lead will accept or return the work.' };
  }
  registerTool({
    name: 'atlas_worker_report', description: 'Submit the final structured hand-off for the delegated lane (summary, changed files, failedChecks, unresolved). Call exactly once when done, then end your turn. A worker report is evidence, not acceptance.',
    parameters: { type: 'object', properties: { summary: { type: 'string' }, changed: { type: 'array', items: { type: 'string' } }, failedChecks: { type: 'array', items: { type: 'string' } }, unresolved: { type: 'array', items: { type: 'string' } }, run: { type: 'string' } }, required: ['summary', 'changed', 'failedChecks', 'unresolved'] },
    output: textOutput,
    execute: async (args, exec) => {
      try { return submitReport(exec, args); } catch (e) { return { ok: false, error: e.message }; }
    },
  });

  // ---- workflow_atlas main tool ------------------------------------------
  const publicRun = (run, exec) => {
    const project = {
      id: run.id, title: run.title, revision: run.revision, stage: run.stage, tier: run.tier, workspace: run.workspace,
      brief: run.brief, briefDraftDigest: run.briefDraft ? briefDigest(run.briefDraft) : null,
      lanes: run.lanes.map(l => ({ id: l.id, role: l.role, scope: l.scope, status: l.status, planVersion: l.plan?.version ?? null, plan: l.plan ? { summary: l.plan.summary, scope: l.plan.scope, questions: l.plan.questions, dependencies: l.plan.dependencies ?? l.plan.deps, contributions: l.plan.contributions } : null, review: l.review ? { version: l.review.version, outcome: l.review.outcome ?? 'pass', actor: l.review.actor, findings: l.review.findings } : null, dispatch: l.dispatch?.active ? { active: true, scope: l.dispatch.scope } : null, lastReport: l.lastReport ?? null })),
      approval: run.approval ? { version: run.approval.version, digest: run.approval.digest } : null,
      delivery: run.delivery, pendingChange: run.deferred ? { id: run.deferred.id, title: run.deferred.title, affected: run.deferred.affected } : null,
      nextAction: A.nextAction(run),
    };
    if (run.stage === 'align' && run.briefDraft) project.humanConfirmation = `[atlas-human:brief] ${run.id} ${briefDigest(run.briefDraft)}`;
    if (run.stage === 'human_plan' && run.approval) project.humanConfirmation = `[atlas-human:plan] ${run.id} ${run.approval.version} ${run.approval.digest}`;
    if (run.stage === 'deliver' && run.delivery) project.humanConfirmation = `[atlas-human:delivery] ${run.id} ${A.deliveryDigest(run)}`;
    return project;
  };
  const publicList = exec => {
    const root = rootOf(exec.agent);
    return [...runs.values()].filter(r => r.rootId === root).map(r => ({ id: r.id, title: r.title, revision: r.revision, stage: r.stage, tier: r.tier, updatedAt: r.updatedAt }));
  };

  const stringList = v => Array.isArray(v) ? v.map(String) : undefined;
  registerTool({
    name: 'workflow_atlas',
    description: 'Stage-gated multi-agent workflow (Workflow Atlas). Governs idea→brief→planning→review→human approval→scoped workers→human acceptance→retrospective. Always pass op and expectedRevision (from the last result). Human gates: after preview_brief, approve_plan, or deliver, show the exact humanConfirmation line to the user and wait for the USER to send it in their own chat message; then call confirm_brief / approve_plan / approve_delivery. NEVER write a confirmation line on the user\'s behalf and never claim approval the user did not send. Ops: inspect, new, brief, preview_brief, confirm_brief, classify, plan, integrate, review, dispatch, accept_work, return_work, deliver, approve_plan, reject_plan, approve_delivery, retrospective, request_change. "plan"/"review"/"integrate" spawn a read-only child when no plan/review object is supplied; otherwise submit the object you authored. Inspect is read-only.',
    parameters: {
      type: 'object', properties: {
        op: { type: 'string', enum: ['inspect', 'new', 'brief', 'preview_brief', 'confirm_brief', 'classify', 'plan', 'integrate', 'review', 'dispatch', 'accept_work', 'return_work', 'deliver', 'approve_plan', 'reject_plan', 'approve_delivery', 'retrospective', 'request_change', 'abort_plan_review'] },
        run: { type: 'string' }, expectedRevision: { type: 'integer' },
        title: { type: 'string' }, goal: { type: 'string' },
        acceptance: { type: 'array', items: { type: 'string' } }, constraints: { type: 'array', items: { type: 'string' } }, evidence: { type: 'array', items: { type: 'string' } }, outOfScope: { type: 'array', items: { type: 'string' } },
        tier: { type: 'string', enum: ['full', 'light'] },
        lanes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, role: { type: 'string', enum: ['frontend', 'backend', 'module', 'lead'] }, scope: { type: 'array', items: { type: 'string' } }, assign: { type: 'object', properties: { provider: { type: 'string' }, model: { type: 'string' }, effort: { type: 'string' } } } }, required: ['id', 'role', 'scope'] } },
        laneId: { type: 'string' }, plan: { type: 'object' }, review: { type: 'object' },
        files: { type: 'array', items: { type: 'string' } }, feedback: { type: 'string' },
        report: { type: 'object' }, reason: { type: 'string' },
        artifact: { type: 'string' }, changed: { type: 'array', items: { type: 'string' } }, tests: { type: 'array', items: { type: 'string' } },
        unresolved: { type: 'array', items: { type: 'string' } },
        outcome: { type: 'string', enum: ['accept', 'return'] },
        note: { type: 'string' }, rules: { type: 'array', items: { type: 'string' } }, actions: { type: 'array', items: { type: 'string' } }, scope: { type: 'array', items: { type: 'string' } },
      },
      required: ['op'],
    },
    output: textOutput,
    timeoutMs: Math.max(30000, (config.timeoutMs ?? 300000) + 30000),
    execute: async (args, exec) => {
      try {
        if (disposed) throw new Error('Plugin is unloading.');
        const op = args?.op;
        if (op === 'inspect') {
          if (args.run !== undefined) return { ok: true, ...publicRun(getRun(args.run), exec) };
          return { ok: true, runs: publicList(exec), configuredRoute: config.route ? { provider: config.route.provider, model: config.route.model } : null, provider: pickProvider() || null, next: publicList(exec).length ? 'Pass op + run + expectedRevision to continue; inspect a run for state.' : 'Call op "new" with a title to start.' };
        }
        if (op === 'new') {
          const workspace = workspaceOf(exec.agent);
          const rootId = exec.agent.id;
          const run = A.createRun({ title: args.title, workspace, contextRoot: rootId });
          run.rootId = rootId;
          runs.set(run.id, run); persist(run);
          return { ok: true, ...publicRun(run, exec), next: 'Draft the brief with op "brief", then "preview_brief".' };
        }
        const run = getRun(args.run);
        requireMain(exec, run);
        let result;
        switch (op) {
          case 'brief': {
            const patch = {}; for (const k of ['goal', 'acceptance', 'constraints', 'evidence', 'outOfScope']) if (args[k] !== undefined) patch[k] = args[k];
            result = A.editBrief(run, patch, args.expectedRevision); break;
          }
          case 'preview_brief': A.previewBrief(run, args.expectedRevision); break;
          case 'confirm_brief': {
            const token = `[atlas-human:brief] ${run.id} ${briefDigest(run.briefDraft ?? run.brief)}`;
            if (!run.briefDraft) throw new Error('Call preview_brief first.');
            if (!userSaid(exec, token)) throw new Error(`The user has not confirmed the brief. Show them this exact line to send in chat: ${token}`);
            A.confirmBrief(run, { expected: args.expectedRevision, actor: 'human', directive: run.id });
            break;
          }
          case 'classify': {
            const lanes = (args.lanes ?? []).map(l => ({ ...l }));
            A.classify(run, { tier: args.tier, lanes, expected: args.expectedRevision });
            break;
          }
          case 'plan': {
            const lane = run.lanes.find(l => l.id === args.laneId);
            if (!lane) throw new Error(`Unknown lane: ${String(args.laneId)}`);
            if (args.plan && typeof args.plan === 'object') { A.setPlan(run, { laneId: lane.id, plan: args.plan, expected: args.expectedRevision }); break; }
            const role = lane.role === 'lead' ? 'lead-planner' : lane.role === 'frontend' ? 'frontend-planner' : lane.role === 'backend' ? 'backend-planner' : 'module-planner';
            const route = routeFor(lane, lane.role === 'lead' ? 'lead' : 'planner');
            const prompt = plannerPrompt('planner', run, lane);
            const { result: child } = await spawnChild(exec, { kind: 'planner', laneId: lane.id, run, role, route, prompt, schema: PLAN_SCHEMA, timeoutMs: config.timeoutMs });
            if (child.stopReason !== 'completed') throw new Error(`Planner stopped: ${child.stopReason}${child.diagnostic ? ` (${child.diagnostic})` : ''}`);
            const plan = child.structured ?? JSON.parse(childText(child));
            if (lane.role === 'lead') throw new Error('Use op "integrate" for the lead lane.');
            A.setPlan(run, { laneId: lane.id, plan, expected: args.expectedRevision });
            break;
          }
          case 'integrate': {
            let plan = args.plan;
            if (!plan || typeof plan !== 'object') {
              const lead = run.lanes.find(l => l.role === 'lead');
              if (!lead) throw new Error('No lead lane in this run.');
              if (run.lanes.some(l => l.role !== 'lead' && !l.plan)) throw new Error('All branch lanes need plans before integration.');
              const route = routeFor(lead, 'lead');
              const { result: child } = await spawnChild(exec, { kind: 'planner', laneId: lead.id, run, role: 'lead-planner', route, prompt: leadPrompt(run), schema: PLAN_SCHEMA, timeoutMs: config.timeoutMs });
              if (child.stopReason !== 'completed') throw new Error(`Lead planner stopped: ${child.stopReason}${child.diagnostic ? ` (${child.diagnostic})` : ''}`);
              plan = child.structured ?? JSON.parse(childText(child));
            }
            const cross = { contract: plan.contract, risk: plan.risk, cost: plan.cost, acceptance: plan.acceptance };
            A.integrateLead(run, { expected: args.expectedRevision, plan, cross });
            break;
          }
          case 'review': {
            const lane = run.lanes.find(l => l.id === args.laneId);
            if (!lane?.plan) throw new Error('Lane has no plan to review.');
            let review = args.review;
            if (!review || typeof review !== 'object') {
              const route = routeFor(lane, 'review');
              const { result: child } = await spawnChild(exec, { kind: 'reviewer', laneId: lane.id, run, role: 'reviewer', route, prompt: reviewerPrompt(run, lane), schema: REVIEW_SCHEMA, timeoutMs: config.timeoutMs });
              if (child.stopReason !== 'completed') throw new Error(`Reviewer stopped: ${child.stopReason}${child.diagnostic ? ` (${child.diagnostic})` : ''}`);
              review = child.structured ?? JSON.parse(childText(child));
            }
            A.acceptReview(run, { laneId: lane.id, expected: args.expectedRevision, review: { actor: 'reviewer', version: lane.plan.version, outcome: review.outcome === 'changes' ? 'changes' : 'pass', findings: stringList(review.findings) ?? [], checks: stringList(review.checks) ?? [] } });
            break;
          }
          case 'approve_plan': {
            if (run.stage !== 'human_plan' || !run.approval) throw new Error('Plan is not awaiting human approval.');
            const token = `[atlas-human:plan] ${run.id} ${run.approval.version} ${run.approval.digest}`;
            if (!userSaid(exec, token)) throw new Error(`The user has not confirmed this plan. Show them this exact line to send in chat: ${token}`);
            A.approvePlan(run, { expected: args.expectedRevision, actor: 'human', directive: `${run.approval.version}:${run.approval.digest}`, reason: args.reason || 'user confirmed plan digest' });
            ledger({ kind: 'plan-approved', runId: run.id, digest: run.approvalHistory.at(-1)?.digest });
            break;
          }
          case 'reject_plan':
            if (run.stage !== 'human_plan') throw new Error('Only a plan awaiting approval can be rejected.');
            A.rejection(run, { expected: args.expectedRevision, reason: args.reason || 'rejected' }); break;
          case 'abort_plan_review':
            if (!['branch', 'lead_review'].includes(run.stage)) throw new Error('Only planning can request changes.');
            A.rejectReview(run, { expected: args.expectedRevision, reason: args.reason || 'main requests revision' }); break;
          case 'dispatch': {
            const lane = run.lanes.find(l => l.id === args.laneId);
            if (!lane) throw new Error(`Unknown lane: ${String(args.laneId)}`);
            if (lane.role === 'lead') throw new Error('The lead lane integrates; it is never dispatched.');
            const files = Array.isArray(args.files) && args.files.length ? args.files : (lane.plan?.scope ?? []);
            const active = [...leases.values()].filter(l => l.kind === 'worker' && l.runId === run.id).length;
            if (active >= (config.maxWorkers ?? 6)) throw new Error('Atlas worker concurrency limit reached.');
            A.markDispatched(run, { laneId: lane.id, scope: files, expected: args.expectedRevision });
            persist(run);
            let spawned;
            try {
              const route = routeFor(lane, 'worker');
              spawned = await spawnChild(exec, { kind: 'worker', laneId: lane.id, run, role: 'worker', route, prompt: workerPrompt(run, lane, files, args.feedback), schema: { type: 'object', properties: {} }, timeoutMs: config.timeoutMs });
            } catch (error) {
              if (lane.dispatch?.active) { lane.dispatch.active = false; lane.status = 'returned'; }
              run.revision++;
              persist(run);
              throw error;
            }
            const { childId, lease, result: child } = spawned;
            const report = lease.report;
            const outcome = { childId, stopReason: child.stopReason, diagnostic: child.diagnostic ?? null, report };
            const laneNow = getRun(run.id).lanes.find(l => l.id === lane.id);
            if (report) {
              laneNow.lastReport = { summary: report.summary, changed: report.changed, failedChecks: report.failedChecks, unresolved: report.unresolved, digest: sha256(JSON.stringify(report)), at: now() };
            } else {
              laneNow.lastReport = { summary: `Worker ended without atlas_worker_report (${child.stopReason}${child.diagnostic ? `: ${child.diagnostic}` : ''}).`, changed: [], failedChecks: ['worker did not submit a report'], unresolved: [], at: now() };
            }
            if (child.stopReason !== 'completed') laneNow.status = 'returned';
            persist(getRun(run.id));
            ledger({ kind: 'worker-finished', runId: run.id, laneId: lane.id, childId, stopReason: child.stopReason, hasReport: Boolean(report) });
            return { ok: true, run: publicRun(getRun(run.id), exec), worker: outcome, next: 'Inspect the worker report and changed files; then call accept_work or return_work with expectedRevision.' };
          }
          case 'accept_work': {
            const lane = run.lanes.find(l => l.id === args.laneId);
            if (!lane) throw new Error(`Unknown lane: ${String(args.laneId)}`);
            const report = normalizeReport(args.report ?? lane.lastReport);
            if (!lane.lastReport && !args.report) throw new Error('No worker report recorded for this lane. Run dispatch first or pass the report returned by dispatch.');
            if (Array.isArray(report.failedChecks) && report.failedChecks.length) throw new Error('Worker reported failed checks; use return_work instead of accepting.');
            const scope = lane.dispatch?.scope ?? [];
            const outside = (report.changed ?? []).filter(p => { try { return !A.within(A.normalizePath(p), scope, true); } catch { return true; } });
            if (outside.length) throw new Error(`Worker reported changes outside the dispatched scope: ${outside.join(', ')}`);
            A.recordWorkerResult(run, { laneId: lane.id, result: 'accept', report, expected: args.expectedRevision });
            break;
          }
          case 'return_work': {
            const lane = run.lanes.find(l => l.id === args.laneId);
            if (!lane) throw new Error(`Unknown lane: ${String(args.laneId)}`);
            A.recordWorkerResult(run, { laneId: lane.id, result: 'return', report: { summary: args.reason || 'Returned by lead for rework', changed: [], failedChecks: [], unresolved: [] }, expected: args.expectedRevision });
            break;
          }
          case 'deliver': {
            A.deliver(run, { expected: args.expectedRevision, artifact: { path: args.artifact }, changed: args.changed ?? [], tests: args.tests ?? [], evidence: args.evidence ?? [], unresolved: args.unresolved ?? [] });
            break;
          }
          case 'approve_delivery': {
            if (run.stage !== 'deliver' || !run.delivery) throw new Error('No delivery is awaiting human decision.');
            const token = `[atlas-human:delivery] ${run.id} ${A.deliveryDigest(run)}`;
            if (!userSaid(exec, token)) throw new Error(`The user has not confirmed delivery. Show them this exact line to send in chat: ${token}`);
            if (!['accept', 'return'].includes(args.outcome)) throw new Error('outcome must be "accept" or "return".');
            A.confirmDelivery(run, { expected: args.expectedRevision, actor: 'human', directive: A.deliveryDigest(run), reason: args.reason || 'user confirmed delivery digest', outcome: args.outcome });
            ledger({ kind: 'delivery-decision', runId: run.id, outcome: args.outcome });
            break;
          }
          case 'retrospective': {
            A.closeRetrospective(run, { expected: args.expectedRevision, note: args.note, rules: args.rules, actions: args.actions });
            break;
          }
          case 'request_change': {
            A.requestChange(run, { expected: args.expectedRevision, title: args.title, reason: args.reason, scope: args.scope, actor: 'main' });
            break;
          }
          default: throw new Error(`Unknown op "${String(op)}".`);
        }
        getRun(run.id);
        persist(run);
        return { ok: true, ...publicRun(run, exec) };
      } catch (error) {
        // Re-read persisted state if memory and disk diverged after a partial adapter step.
        try { const latest = args?.run && runs.get(args.run); if (latest) persist(latest); } catch { /* ignore */ }
        return { ok: false, error: error?.message ?? String(error) };
      }
    },
  });

  function childText(child) {
    return (child.output ?? []).filter(b => b?.type === 'text').map(b => b.text).join('\n').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  function plannerPrompt(kind, run, lane) {
    const lead = kind === 'lead';
    return [
      `You are the ${lead ? 'Lead Planner' : `${lane.role} Planner`} for a gated workflow. You are read-only.`,
      `Run: ${run.id} — ${run.title}`,
      `Confirmed brief:\n${JSON.stringify(run.brief, null, 2)}`,
      lead ? `Branch plans:\n${run.lanes.filter(l => l.role !== 'lead').map(l => JSON.stringify({ id: l.id, role: l.role, scope: l.scope, plan: l.plan })).join('\n')}`
           : `Your lane: id=${lane.id}, role=${lane.role}, approved write scope=${JSON.stringify(lane.scope)}. Do not propose files outside this scope.`,
      lead ? 'Integrate into ONE plan. Populate "contributions" with each branch lane id exactly once. Document shared interfaces/contracts and cross-lane impact in "dependencies" (non-empty when frontend and backend both exist). Provide contract, risk, cost and acceptance as strings.'
           : 'Produce a concrete, testable plan inside your lane scope. Read files in the workspace only if needed.',
      'Output JSON only, matching the schema: summary, approach, scope[], questions[] (use [] if none), evidence[] (facts with file paths/observations), tests[].',
    ].join('\n\n');
  }
  function leadPrompt(run) { const lead = run.lanes.find(l => l.role === 'lead'); return plannerPrompt('lead', run, lead); }
  function reviewerPrompt(run, lane) {
    return [
      'You are an independent reviewer. You are read-only.',
      `Run: ${run.id} — ${run.title}`,
      `Brief:\n${JSON.stringify(run.brief, null, 2)}`,
      `Lane ${lane.id} (${lane.role}) write scope ${JSON.stringify(lane.scope)} plan version ${lane.plan.version}:`,
      JSON.stringify(lane.plan, null, 2),
      'Check: alignment with brief/acceptance, scope, missing tests, contract risks. Return JSON only matching schema: {outcome:"pass"|"changes", findings:[...], checks:[...]}. Use "changes" if material problems exist.',
    ].join('\n\n');
  }
  function workerPrompt(run, lane, files, feedback) {
    return [
      `You are the dispatched ${lane.role} worker for lane "${lane.id}" in workflow run ${run.id}.`,
      `Confirmed brief:\n${JSON.stringify(run.brief, null, 2)}`,
      `Approved plan (version ${lane.plan.version}):\n${JSON.stringify(lane.plan, null, 2)}`,
      `You may ONLY modify these approved files (or files under these approved directories): ${JSON.stringify(files)}.`,
      'Tools: use atlas_worker_read to inspect a file (returns sha256), atlas_worker_write to create/replace (pass expectedSha256 from the read, or null for a new file), and atlas_worker_report once at the end.',
      'Do NOT use any other tool: no shell, no edit/write tools, no subagents. Tools outside your grant will be denied.',
      feedback ? `Lead feedback for this round:\n${feedback}` : '',
      'When done, call atlas_worker_report with {summary, changed:[files actually changed], failedChecks:[...], unresolved:[...]}, then end your turn immediately.',
    ].filter(Boolean).join('\n\n');
  }

  // ---- system prompt guidance (small, always-on) -------------------------
  try {
    const off = ctx.get('systemPrompt')?.section?.({
      name: 'workflow-atlas:guide', order: 60,
      text: 'Workflow Atlas plugin: for tasks that warrant staged planning, use the workflow_atlas tool (inspect first). Human confirmation lines ([atlas-human:...]) are only valid when the user sends them. Delegate planning/review only through workflow_atlas; use its dispatch for bounded workers.',
    });
    if (typeof off === 'function') ctx.effect?.(() => off, 'workflow-atlas:guide');
  } catch { /* prompt section is optional */ }

  // ---- slash command /atlas ----------------------------------------------
  try {
    const off = ctx.get('commands')?.register?.({
      name: 'atlas', description: 'Show Workflow Atlas runs for this conversation',
      input: { hint: '[run-id]' },
      handler: async (invocation) => {
        const agent = invocation?.agent ?? invocation?.session?.agent;
        const root = agent ? rootOf(agent) : null;
        const mine = [...runs.values()].filter(r => !root || r.rootId === root);
        if (!mine.length) return { kind: 'success', text: 'Workflow Atlas: no runs in this conversation yet. Ask the assistant to start one with the workflow_atlas tool ("new").' };
        return { kind: 'success', text: mine.map(r => `${r.id} · ${r.stage} · rev ${r.revision} · ${r.title}`).join('\n') };
      },
    });
    if (typeof off === 'function') ctx.effect?.(() => off, 'workflow-atlas:command');
  } catch { /* optional */ }

  // ---- status route for the composer dock --------------------------------
  try {
    ctx.inject?.(['webServer'], scoped => {
      const web = scoped.get('webServer');
      if (!web?.register) return;
      scoped.effect(() => web.register({
        kind: 'prefix', path: '/workflow-atlas', auth: 'anonymous',
        handler: (req, res) => {
          try {
            if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
            const u = new URL(req.url ?? '/', 'http://dsh.internal');
            if (!u.pathname.endsWith('/runs')) { res.writeHead(404); res.end(); return; }
            const rootId = u.searchParams.get('sessionId');
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
            const confirmationOf = r => {
              if (r.stage === 'align' && r.briefDraft) return `[atlas-human:brief] ${r.id} ${briefDigest(r.briefDraft)}`;
              if (r.stage === 'human_plan' && r.approval) return `[atlas-human:plan] ${r.id} ${r.approval.version} ${r.approval.digest}`;
              if (r.stage === 'deliver' && r.delivery) return `[atlas-human:delivery] ${r.id} ${A.deliveryDigest(r)}`;
              return null;
            };
            res.end(JSON.stringify(rootId ? [...runs.values()].filter(r => r.rootId === rootId).map(r => ({ id: r.id, title: r.title, stage: r.stage, tier: r.tier, revision: r.revision, nextAction: A.nextAction(r), confirmation: confirmationOf(r), updatedAt: r.updatedAt })) : []));
          } catch { res.writeHead(500); res.end(); }
        },
      }), 'workflow-atlas:status-route');
    });
  } catch { /* optional */ }

  // ---- lifecycle ---------------------------------------------------------
  ctx.effect?.(() => () => {
    disposed = true;
    for (const lease of leases.values()) { try { lease.activation?.dispose?.(); } catch { /* ignore */ } }
    leases.clear();
  }, 'workflow-atlas:lifecycle');

  return { leases, runs, dataDir };
}
