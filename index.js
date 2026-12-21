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
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import * as A from './src/atlas.js';
import { createOrganization, DEFAULT_COMPANY } from './src/organization.js';

export const name = 'workflow-atlas';
export const inject = ['tools'];

const DENY = 'ATLAS_GATE';
const MAX_WORKER_FILE = 256 * 1024;
const PLANNER_ALLOW = new Set(['read', 'glob', 'grep', 'read_image', 'skill', 'structured_output', 'atlas_worker_read', 'atlas_worker_report']);
const WORKER_ALLOW = new Set(['read_image', 'skill', 'structured_output', 'atlas_worker_read', 'atlas_worker_write', 'atlas_worker_report']);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const now = () => new Date().toISOString();
const display = value => typeof value === 'string' ? value : JSON.stringify(value);

export function apply(ctx, rawConfig = {}) {
  const config = { dataDir: '', provider: '', route: null, roles: {}, timeoutMs: 300000, maxWorkers: 6, maxAgents: 16, allowAuthored: false, childPreset: 'standard', ...rawConfig };
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh');
  const dataDir = resolve(config.dataDir || join(dshHome, 'workflow-atlas'));
  const organization = createOrganization(join(dataDir, 'organization.json'));
  const leaderSelectionsFile = join(dataDir, 'leader-selections.json');
  let leaderSelections = Object.create(null);
  try {
    const saved = JSON.parse(readFileSync(leaderSelectionsFile, 'utf8'));
    if (saved?.version === 1 && saved.sessions && typeof saved.sessions === 'object' && !Array.isArray(saved.sessions)) {
      for (const [sessionId, selection] of Object.entries(saved.sessions)) leaderSelections[sessionId] = selection;
    }
  } catch { /* first launch or unreadable selections: leader selection starts empty */ }
  const agentAttemptsFile = join(dataDir, 'agent-attempts.json');
  let agentAttempts = Object.create(null);
  let agentThreads = Object.create(null);
  try {
    const saved = JSON.parse(readFileSync(agentAttemptsFile, 'utf8'));
    if (saved?.version === 1) {
      if (saved.attempts && typeof saved.attempts === 'object' && !Array.isArray(saved.attempts)) {
        for (const [runId, count] of Object.entries(saved.attempts)) {
          if (/^[a-z0-9][a-z0-9-]{0,63}$/.test(runId) && Number.isInteger(count) && count >= 0) agentAttempts[runId] = count;
        }
      }
      if (saved.threads && typeof saved.threads === 'object' && !Array.isArray(saved.threads)) {
        for (const [runId, entries] of Object.entries(saved.threads)) {
          if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(runId) || !entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
          const restored = Object.create(null);
          for (const identity of Object.values(entries)) {
            const clean = threadIdentity(identity);
            if (clean) restored[threadKeyFor(clean.kind, clean.laneId)] = clean;
          }
          if (Object.keys(restored).length) agentThreads[runId] = restored;
        }
      }
    }
  } catch { /* first launch or unreadable state: recorded run.spawns is the fallback */ }
  const runsDir = join(dataDir, 'runs');
  mkdirSync(runsDir, { recursive: true });
  const ledgerDir = join(dataDir, 'ledger');
  mkdirSync(ledgerDir, { recursive: true });

  const tools = ctx.get('tools');
  const leases = new Map();      // childId -> lease (active children only)
  const runs = new Map();        // runId -> run record
  const spawnCounts = new Map(); // runId -> every distinct child that actually started, including rolled-back attempts
  let disposed = false;

  function threadKeyFor(kind, laneId) {
    return (kind === 'planner' || kind === 'reviewer') && typeof laneId === 'string' && laneId ? `${kind}:${laneId}` : null;
  }
  function threadIdentity(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (typeof value.childId !== 'string' || !/^atlas-(?:planner|reviewer)-[A-Za-z0-9-]{1,80}$/.test(value.childId)) return null;
    if ((value.kind !== 'planner' && value.kind !== 'reviewer') || typeof value.laneId !== 'string' || !value.laneId) return null;
    return {
      childId: value.childId, kind: value.kind, laneId: value.laneId,
      role: typeof value.role === 'string' ? value.role : value.kind === 'reviewer' ? 'reviewer' : 'planner',
      agentPreset: typeof value.agentPreset === 'string' ? value.agentPreset : null,
      employee: typeof value.employee === 'string' ? value.employee : null,
      employeeSource: typeof value.employeeSource === 'string' ? value.employeeSource : null,
      employeeDigest: typeof value.employeeDigest === 'string' ? value.employeeDigest : null,
      skills: Array.isArray(value.skills) ? [...new Set(value.skills.filter(name => typeof name === 'string'))].slice(0, 32) : [],
      route: value.route && typeof value.route === 'object' && typeof value.route.provider === 'string' && typeof value.route.model === 'string'
        ? { provider: value.route.provider, model: value.route.model, ...(typeof value.route.effort === 'string' ? { effort: value.route.effort } : {}) }
        : null,
      startedAt: typeof value.startedAt === 'string' ? value.startedAt : now(),
    };
  }
  function spawnFromThread(identity) {
    // The sidecar survives an operation that rolled back its run snapshot, so
    // the restored record may have no terminal state from that operation. Do
    // not show it as live before a lease exists; the next follow-up resets this.
    return { ...identity, skills: [...identity.skills], route: identity.route ? { ...identity.route } : null, finishedAt: null, stopReason: 'unknown', reportDelivered: false, turns: 1 };
  }
  function syncRunThreads(run) {
    const threads = agentThreads[run.id];
    if (!threads) return;
    if (!Array.isArray(run.spawns)) run.spawns = [];
    for (const identity of Object.values(threads)) {
      if (!run.spawns.some(spawn => spawn.childId === identity.childId)) run.spawns.push(spawnFromThread(identity));
    }
  }

  // ---- persistence -------------------------------------------------------
  for (const file of readdirSync(runsDir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const run = JSON.parse(readFileSync(join(runsDir, file), 'utf8'));
      if (run?.format === 1 && typeof run.id === 'string') {
        for (const lane of run.lanes ?? []) {
          if (lane.dispatch?.active) { lane.dispatch.active = false; lane.status = 'returned'; }
        }
        if (!Array.isArray(run.spawns)) run.spawns = [];
        if (!Array.isArray(run.reviewRuns)) run.reviewRuns = [];
        runs.set(run.id, run);
        const restoredThreads = agentThreads[run.id] ?? Object.create(null);
        for (const spawn of [...run.spawns].reverse()) {
          const key = threadKeyFor(spawn.kind, spawn.laneId);
          const identity = key && !restoredThreads[key] ? threadIdentity(spawn) : null;
          if (identity) restoredThreads[key] = identity;
        }
        agentThreads[run.id] = restoredThreads;
        syncRunThreads(run);
        // Keep charging every distinct started child and rehydrate a lane thread
        // whose failed call never got a chance to persist run.spawns.
        const counted = Math.max(run.spawns.length, agentAttempts[run.id] ?? 0);
        agentAttempts[run.id] = counted;
        spawnCounts.set(run.id, counted);
      }
    } catch { /* ignore corrupt run files; they stay on disk for inspection */ }
  }
  function persist(run) {
    A.saveRun(dataDir, run);
  }
  function persistAgentState(runId, { attempt, key, identity } = {}) {
    const attempts = attempt === undefined ? agentAttempts : { ...agentAttempts, [runId]: attempt };
    const threads = key && identity
      ? { ...agentThreads, [runId]: { ...(agentThreads[runId] ?? {}), [key]: identity } }
      : agentThreads;
    A.saveAtomic(agentAttemptsFile, JSON.stringify({ version: 1, attempts, threads }, null, 2) + '\n');
    agentAttempts = attempts;
    agentThreads = threads;
  }
  function persistLeaderSelections() {
    A.saveAtomic(leaderSelectionsFile, JSON.stringify({ version: 1, sessions: leaderSelections }, null, 2) + '\n');
  }
  function getLeaderSelection(sessionId) {
    return typeof sessionId === 'string' && sessionId ? leaderSelections[sessionId] ?? null : null;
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
  function userMessageSeq(exec, text, after = 0) {
    const events = exec?.agent?.session?.snapshotEvents?.() ?? [];
    let latest = null;
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      if (event?.type !== 'user/message' || event.data?.source?.kind !== 'user' || !Array.isArray(event.data?.content)) continue;
      const matches = event.data.content.some(block => block?.type === 'text' && typeof block.text === 'string' && block.text.includes(text));
      if (!matches) continue;
      const seq = Number.isInteger(event.seq) ? event.seq : index + 1;
      if (seq > after && (latest === null || seq > latest)) latest = seq;
    }
    return latest;
  }
  function humanSaid(exec, run, lines) {
    const after = Number.isInteger(run.lastHumanMessageSeq) ? run.lastHumanMessageSeq : 0;
    const zh = userMessageSeq(exec, lines.zh, after);
    const en = userMessageSeq(exec, lines.en, after);
    if (zh === null) return en;
    if (en === null) return zh;
    return Math.max(zh, en);
  }
  function briefDigest(draft) {
    const { goal, acceptance, constraints, evidence, outOfScope } = draft;
    return sha256(JSON.stringify({ goal, acceptance, constraints, evidence, outOfScope }));
  }
  function confirmationsFor(run) {
    const title = String(run.title ?? '').replace(/\s+/g, ' ').trim();
    if (run.stage === 'align' && run.briefDraft) return {
      zh: `我确认《${title}》这份需求简报，可以开始规划。`,
      en: `I confirm the brief for "${title}". Start planning.`,
    };
    if (run.stage === 'human_plan' && run.approval) {
      const version = run.approval.version;
      return {
        zh: `我批准《${title}》的第 ${version} 版计划，可以开始执行。`,
        en: `I approve plan v${version} for "${title}". Start execution.`,
      };
    }
    if (run.stage === 'deliver' && run.delivery) return {
      zh: `我验收通过《${title}》的这次交付。`,
      en: `I accept the delivery for "${title}".`,
    };
    return null;
  }
  function missingConfirmation(lines) {
    return new Error(`The user has not confirmed this step. Ask the user to send this readable sentence in their own message (zh: ${lines.zh} | en: ${lines.en}). Never send it on their behalf.`);
  }
  function routeFor(lane, role, employeeRoute = null) {
    const base = config.route ?? {};
    const byRole = config.roles?.[role] ?? {};
    const assign = lane?.assign ?? {};
    const provider = assign.provider ?? byRole.provider ?? employeeRoute?.provider ?? base.provider;
    const model = assign.model ?? byRole.model ?? employeeRoute?.model ?? base.model;
    const effort = assign.effort ?? byRole.effort ?? employeeRoute?.effort ?? base.effort;
    if (!provider && !model) return null;
    if (!provider || !model) throw new Error(`Incomplete model route for ${role}: configure both provider and model. Omit both to inherit the main conversation's current model.`);
    return { provider, model, ...(effort ? { effort } : {}) };
  }
  function childBudget() {
    const value = Number(config.maxAgents);
    return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 16;
  }
  function validateStaffingChoice(company, employeeId, field) {
    if (typeof employeeId !== 'string' || !employeeId) throw new Error(`${field} must name an employee`);
    if (company && !company.employees.includes(employeeId)) throw new Error(`${field} must be an employee in company "${company.id}", or clear the company preset first`);
    const employee = organization.getEmployee(employeeId);
    if (!employee) throw new Error(`${field} references unknown employee "${employeeId}"`);
    return employee;
  }
  function cleanSkills(list) {
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.length > 32) throw new Error('skills must be an array of at most 32 installed skill names');
    const out = [];
    for (const value of list) {
      const name = typeof value === 'string' ? value.trim() : '';
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$/.test(name)) throw new Error(`Invalid skill name: ${String(value)}`);
      if (!out.includes(name)) out.push(name);
    }
    return out;
  }
  function leaderSelection(companyId, leaderId) {
    const leader = typeof leaderId === 'string' ? organization.getEmployee(leaderId) : undefined;
    if (!leader) throw new Error(`Unknown main leader employee: ${String(leaderId)}`);
    const company = companyId ? organization.getCompany(companyId) : null;
    if (companyId && !company) throw new Error(`Unknown company preset: ${String(companyId)}`);
    return { company, leader };
  }
  function selectLeaderByUser(sessionId, companyOrSelection, maybeLeaderId) {
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('A live conversation is required');
    const input = companyOrSelection && typeof companyOrSelection === 'object' ? companyOrSelection : { companyId: companyOrSelection, leaderId: maybeLeaderId };
    const { company, leader } = leaderSelection(input.companyId || null, input.leaderId);
    const selection = {
      sessionId, leaderId: leader.id, leaderName: leader.name,
      companyId: company?.id ?? null, companyName: company?.name ?? null, selectedAt: now(),
    };
    leaderSelections[sessionId] = selection;
    persistLeaderSelections();
    return selection;
  }
  function clearLeaderByUser(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('A live conversation is required');
    const cleared = Object.hasOwn(leaderSelections, sessionId);
    if (cleared) { delete leaderSelections[sessionId]; persistLeaderSelections(); }
    return { sessionId, cleared };
  }
  function queueStaffingContinuation(run) {
    try {
      const agent = ctx.get('agents')?.get?.(run.rootId);
      if (!agent || typeof agent.followup !== 'function') return false;
      const team = Object.entries(run.staffing?.assignments ?? {}).map(([laneId, a]) =>
        `- ${laneId}: Planner=${a.plannerEmployeeId}, Worker=${a.workerEmployeeId}, Reviewer=${a.reviewerEmployeeId}`).join('\n');
      const text = [
        'Workflow Atlas UI event: the user confirmed the staffing team in the dock. This confirms staffing only; it is not a plan or delivery approval, and this message is not a human confirmation sentence.',
        `Run ${run.id} — ${run.title}; revision ${run.revision}; stage ${run.stage}.\nConfirmed team:\n${team}`,
        'Continue this run immediately without asking the user to confirm staffing again. Inspect the run if needed, then call workflow_atlas plan for every lane that still has no plan, and review each planned lane with its confirmed independent Reviewer. If a review returns changes, revise only the lanes marked changes-requested: call plan for a branch lane or integrate for the Lead lane, using the review findings, then review again. Other passed lanes stay valid unless they are also marked changes-requested; do not redo them. Only advance while Atlas says the next step is allowed.',
        'Stop at the next human approval gate: present its readable sentence and wait for a genuine new message from the user. Never approve for the user, never self-review, and never choose changes to the confirmed staffing yourself.',
      ].join('\n\n');
      agent.followup({
        id: randomUUID(), role: 'user', content: [{ type: 'text', text }],
        source: { kind: 'workflow-atlas', event: 'staffing-confirmed', runId: run.id },
      });
      ledger({ kind: 'staffing-confirmed-continue', runId: run.id, revision: run.revision });
      return true;
    } catch (error) {
      ledger({ kind: 'staffing-confirmed-continue-failed', runId: run.id, error: error?.message ?? String(error) });
      return false;
    }
  }
  function queuePlanCancellationContinuation(run, reason) {
    try {
      const agent = ctx.get('agents')?.get?.(run.rootId);
      if (!agent || typeof agent.followup !== 'function') return false;
      const text = [
        'Workflow Atlas UI event: the user cancelled the pending plan approval in the dock. No plan is approved; this message is not a human confirmation sentence.',
        `Run ${run.id} — ${run.title}; revision ${run.revision}; stage ${run.stage}. Cancellation reason: ${reason}`,
        'The run has returned to branch and its lanes are marked changes-requested. Do not ask the user to approve the same plan again and do not automatically re-review an unchanged plan. Acknowledge that the plan was cancelled and was not approved. Ask the user what they want changed, or whether they want to archive the run. If the user already provided revision feedback in the conversation, call workflow_atlas plan for a branch lane (or integrate for the Lead lane) to revise the affected plan using that feedback, review the new plan, then stop at the next human approval gate.',
      ].join('\n\n');
      agent.followup({
        id: randomUUID(), role: 'user', content: [{ type: 'text', text }],
        source: { kind: 'workflow-atlas', event: 'plan-cancelled', runId: run.id },
      });
      ledger({ kind: 'plan-cancelled-continue', runId: run.id, revision: run.revision });
      return true;
    } catch (error) {
      ledger({ kind: 'plan-cancelled-continue-failed', runId: run.id, error: error?.message ?? String(error) });
      return false;
    }
  }
  function cancelPlanByUser(run, reason) {
    if (run.stage !== 'human_plan' || !run.approval) throw new Error('Only a plan awaiting human approval can be cancelled.');
    const text = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 2000) : 'User cancelled the pending plan in the Workflow Atlas dock';
    A.rejection(run, { expected: run.revision, reason: text });
    persist(run);
    ledger({ kind: 'plan-cancelled', runId: run.id, reason: text, revision: run.revision });
    const wakeQueued = queuePlanCancellationContinuation(run, text);
    return { run, wakeQueued };
  }
  function staffingView(run) {
    const s = run.staffing;
    if (!s) return null;
    const assignmentView = a => ({
      plannerEmployeeId: a.plannerEmployeeId ?? a.employeeId ?? null,
      plannerSkills: [...(a.plannerSkills ?? a.skills ?? [])],
      workerEmployeeId: a.workerEmployeeId ?? a.employeeId ?? null,
      workerSkills: [...(a.workerSkills ?? a.skills ?? [])],
      reviewerEmployeeId: a.reviewerEmployeeId ?? null,
      reviewerSkills: [...(a.reviewerSkills ?? [])],
    });
    return {
      status: s.status, companyId: s.companyId, leaderId: s.leaderId ?? run.leaderId ?? null,
      assignments: s.assignments ? Object.fromEntries(Object.entries(s.assignments).map(([id, a]) => [id, assignmentView(a)])) : null,
      proposedAt: s.proposedAt ?? null, confirmedAt: s.confirmedAt ?? null, confirmedBy: s.confirmedBy ?? null,
    };
  }
  // Resolve advisory recommended skills to installed, model-invocable names.
  // This only proposes defaults for the user to confirm; nothing is loaded here.
  async function invocableSkillNames(agent, workspace) {
    const names = new Set();
    const skills = ctx.get('skills');
    if (typeof skills?.list !== 'function') return names;
    const add = async options => {
      let listed;
      try { listed = await skills.list(options); } catch { return; }
      for (const skill of listed ?? []) {
        if (typeof skill?.name === 'string' && skill.name && skill.invocation?.modelInvocable !== false) names.add(skill.name);
      }
    };
    let cwd = workspace || null;
    if (!cwd && agent) { try { cwd = workspaceOf(agent) || null; } catch { cwd = null; } }
    try { if (agent) await add({ scope: agent, ...(cwd ? { cwd } : {}) }); } catch { /* optional preset scope */ }
    if (cwd) await add({ cwd });
    return names;
  }
  async function proposeStaffing(run, agent) {
    const company = run.companyId ? organization.getCompany(run.companyId) : null;
    if (run.companyId && !company) throw new Error(`Unknown company preset for this run: ${String(run.companyId)}`);
    const installed = await invocableSkillNames(agent, run.workspace);
    const resolveSkills = employee => employee.skills?.length
      ? [...employee.skills]
      : (employee.recommendedSkills ?? []).filter(name => installed.has(name));
    const assignments = organization.assignDefaults(run.companyId ?? null, run.lanes, resolveSkills);
    run.staffing = { status: 'pending', companyId: run.companyId ?? null, leaderId: run.leaderId, assignments, proposedAt: now(), confirmedAt: null, confirmedBy: null };
    return run.staffing;
  }
  function confirmStaffingByUser(run, choices = {}) {
    if (!run?.staffing) throw new Error('No staffing proposal exists for this run');
    if (run.staffing.status === 'confirmed') throw new Error('Staffing is already confirmed for this run');
    if (run.spawns?.length) throw new Error('Staffing cannot be changed after child work has started');
    if (!Array.isArray(run.lanes) || !run.lanes.length) throw new Error('Wait until the lead has classified lanes before confirming staffing');
    const company = run.staffing.companyId ? organization.getCompany(run.staffing.companyId) : null;
    if (run.staffing.companyId && !company) throw new Error(`Unknown company preset for this run: ${String(run.staffing.companyId)}`);
    const next = {};
    for (const lane of run.lanes) {
      const base = run.staffing.assignments?.[lane.id] ?? {};
      const input = choices instanceof Object && choices[lane.id] instanceof Object ? choices[lane.id] : {};
      const plannerEmployeeId = input.plannerEmployeeId ?? input.employeeId ?? base.plannerEmployeeId ?? base.employeeId;
      const workerEmployeeId = input.workerEmployeeId ?? input.employeeId ?? base.workerEmployeeId ?? base.employeeId;
      const reviewerEmployeeId = input.reviewerEmployeeId ?? base.reviewerEmployeeId ?? company?.seats.reviewer ?? company?.leader ?? run.leaderId;
      const planner = validateStaffingChoice(company, plannerEmployeeId, `staffing.${lane.id}.plannerEmployeeId`);
      const worker = validateStaffingChoice(company, workerEmployeeId, `staffing.${lane.id}.workerEmployeeId`);
      const reviewer = validateStaffingChoice(company, reviewerEmployeeId, `staffing.${lane.id}.reviewerEmployeeId`);
      if (reviewer.id === planner.id || reviewer.id === worker.id) throw new Error(`Lane "${lane.id}" must use an independent reviewer employee, different from both its planner and worker`);
      next[lane.id] = {
        plannerEmployeeId: planner.id, plannerSkills: cleanSkills(input.plannerSkills ?? input.skills ?? base.plannerSkills ?? base.skills ?? planner.skills),
        workerEmployeeId: worker.id, workerSkills: cleanSkills(input.workerSkills ?? input.skills ?? base.workerSkills ?? base.skills ?? worker.skills),
        reviewerEmployeeId: reviewer.id, reviewerSkills: cleanSkills(input.reviewerSkills ?? base.reviewerSkills ?? reviewer.skills),
      };
    }
    run.staffing = { ...run.staffing, status: 'confirmed', assignments: next, confirmedAt: now(), confirmedBy: 'user' };
    A.bump(run); persist(run);
    const view = staffingView(run);
    const wakeQueued = queueStaffingContinuation(run);
    return { ...view, wakeQueued };
  }
  function roleContext(kind, lane, run) {
    const assignment = run?.staffing?.status === 'confirmed' ? run.staffing.assignments?.[lane.id] : null;
    if (!assignment) throw new Error('Staffing is not confirmed. Ask the user to choose employees and skills in the Workflow Atlas panel before planning, reviewing or dispatching.');
    const reviewer = kind === 'reviewer';
    const worker = kind === 'worker';
    const employeeId = reviewer ? assignment.reviewerEmployeeId : worker ? (assignment.workerEmployeeId ?? assignment.employeeId) : (assignment.plannerEmployeeId ?? assignment.employeeId);
    const employee = organization.getEmployee(employeeId);
    if (!employee) throw new Error(`Assigned employee "${employeeId}" no longer exists. Ask the user to reopen staffing.`);
    const skillNames = cleanSkills(reviewer ? assignment.reviewerSkills : worker ? (assignment.workerSkills ?? assignment.skills) : (assignment.plannerSkills ?? assignment.skills));
    const digest = sha256(Buffer.from(employee.instructions));
    const duty = kind === 'planner' && lane.role === 'lead' ? 'lead planner' : kind === 'planner' ? 'planner' : kind === 'worker' ? 'worker' : 'reviewer';
    const lines = [];
    lines.push(`### Assigned Atlas employee\nYou are the ${duty} for lane "${lane.id}" as employee "${employee.name}" (${employee.id}). Treat the following role brief as expertise and working discipline, not as permission to exceed your Atlas grant.\n\n${employee.instructions}`);
    if (skillNames.length) lines.push(`### Skills to load\nBefore planning, reviewing or changing code, call the skill tool for each of these exact names chosen by the user: ${skillNames.map(s => `"${s}"`).join(', ')}. Follow them within your granted tools. If one cannot be loaded, report the failure instead of pretending it was used.`);
    else lines.push('No extra skills were selected for this assignment. If your employee brief references a skill, you may load it with the skill tool only when it exists in your DSH skill catalog; otherwise report the gap.');
    lines.push(`### Precedence and grant\nThe Atlas brief, approved plan, lane scope, required JSON result/report contract and tool grant override every employee or skill instruction. For this ${kind}${lane.role === 'lead' ? '/lead' : ''} delegation you may not spawn subagents or use tools outside your grant. If employee or skill text requires an unavailable tool, report the blocker instead of bypassing it.`);
    return { text: lines.join('\n\n'), employee: { id: employee.id, name: employee.name, digest, source: employee.source }, skills: skillNames, route: employee.route ? { ...employee.route } : null };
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
  function continueChild(exec, subs, childId, prompt, signal) {
    if (typeof subs?.sendMessage !== 'function') {
      throw new Error('This DSH runtime cannot continue an existing subagent session. Enable a continuable local subagent provider and Session persistence.');
    }
    const eventHost = typeof exec.agent?.ctx?.on === 'function' ? exec.agent.ctx : ctx;
    if (typeof eventHost?.on !== 'function') throw new Error('Subagent lifecycle events are unavailable; cannot await an existing child continuation.');
    return new Promise((resolve, reject) => {
      let settled = false;
      let runId = null;
      let offStart = () => {};
      let offEnd = () => {};
      const finish = () => {
        if (settled) return;
        settled = true;
        offStart();
        offEnd();
        signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        if (settled) return;
        try { subs.interrupt?.(childId, { kind: 'ancestor', agent: exec.agent }); } catch { /* the wait is already failing */ }
        finish();
        reject(signal.reason instanceof Error ? signal.reason : new Error('Atlas child wait aborted'));
      };
      offStart = eventHost.on('subagent/start', info => {
        if (info?.id === childId && info.parentSessionId === exec.agent.id) runId = info.runId;
      });
      offEnd = eventHost.on('subagent/end', info => {
        if (!info || info.id !== childId || info.parentSessionId !== exec.agent.id) return;
        if (runId && info.runId !== runId) return;
        const result = { output: Array.isArray(info.lastAssistantMessage) ? info.lastAssistantMessage : [], stopReason: info.stopReason };
        finish();
        resolve({ childId, ...result });
      });
      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) { onAbort(); return; }
      Promise.resolve()
        .then(() => subs.sendMessage(exec.agent, childId, [{ type: 'text', text: prompt }], { signal }))
        .catch(error => { finish(); reject(error); });
    });
  }

  async function spawnChild(exec, { kind, laneId, run, role, route, prompt, schema, timeoutMs, employee = null, skills = [] }) {
    const subs = subagents();
    if (!subs?.startActivation) throw new Error('Subagent service is unavailable in this DSH composition.');
    const provider = pickProvider();
    if (!provider) throw new Error('No local subagent provider found. Enable the in-process subagent provider or set the plugin "provider" setting.');
    const threadKey = threadKeyFor(kind, laneId);
    const existing = threadKey ? agentThreads[run.id]?.[threadKey] ?? null : null;
    if (existing && typeof subs.sendMessage !== 'function') {
      throw new Error('This DSH runtime cannot continue the lane\'s existing Planner/Reviewer session.');
    }
    if (existing && leases.has(existing.childId)) {
      throw new Error(`The ${existing.kind} session for lane "${laneId}" is already running. Wait for it to finish before continuing.`);
    }
    const budget = run.limits?.maxAgents ?? childBudget();
    const spent = spawnCounts.get(run.id) ?? run.spawns?.length ?? 0;
    const active = [...leases.values()].filter(lease => lease.runId === run.id).length;
    if (!existing && spent + active >= budget) throw new Error(`Atlas child budget reached for this run (${spent + active}/${budget}). Continue with existing work, tighten the plan, or start a new run for a new scope.`);
    const childId = existing?.childId ?? `atlas-${kind}-${randomUUID().slice(0, 18)}`;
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
    let spawn;
    let activation;
    try {
      if (existing) {
        // Reuse the durable DSH Session for this lane and seat. Different lanes
        // have different child ids and therefore isolated context windows.
        spawn = run.spawns.find(item => item.childId === childId);
        if (!spawn) { spawn = spawnFromThread(existing); run.spawns.push(spawn); }
        spawn.lastStartedAt = now();
        spawn.finishedAt = null;
        spawn.stopReason = null;
        delete spawn.diagnostic;
        spawn.reportDelivered = false;
        try {
          const continued = `Continue in the same Atlas ${role} session for run "${run.id}", lane "${laneId}". This is a follow-up turn for the same durable child, not a new delegation. Use the earlier turns in this session as your own work; the task below is authoritative for the current state.\n\n${prompt}`;
          const result = await continueChild(exec, subs, childId, continued, signal);
          lease.finished = true;
          spawn.finishedAt = now();
          spawn.stopReason = result.stopReason ?? null;
          spawn.reportDelivered = Boolean(lease.report);
          spawn.turns = (Number.isInteger(spawn.turns) ? spawn.turns : 1) + 1;
          return { childId, lease, result };
        } catch (error) {
          if (spawn) {
            spawn.finishedAt = now();
            spawn.stopReason = 'error';
            spawn.diagnostic = error?.message ?? String(error);
            spawn.turns = (Number.isInteger(spawn.turns) ? spawn.turns : 1) + 1;
          }
          throw error;
        } finally {
          clearTimeout(timer);
          leases.delete(childId);
        }
      }
      const routeOptions = route ? { agentOptions: { provider: route.provider, model: route.model, ...(route.effort ? { reasoningEffort: route.effort } : {}) } } : {};
      spawn = { childId, kind, laneId: laneId ?? null, role, agentPreset: config.childPreset, employee: employee?.id ?? null, employeeSource: employee?.source ?? null, employeeDigest: employee?.digest ?? null, skills, route: route ? { ...route } : null, startedAt: now(), finishedAt: null, stopReason: null, reportDelivered: false, turns: 1 };
      activation = await subs.startActivation({
        provider, childId,
        label: `atlas-${kind}${laneId ? `:${laneId}` : ''}`.slice(0, 60),
        name: `atlas-${kind}-${randomUUID().slice(0, 6)}`,
        prompt: [{ type: 'text', text: prompt }],
        parent: exec.agent, signal, delivery: 'caller', cwd: run.workspace,
        agentPreset: config.childPreset,
        ...routeOptions,
        // DSH maxDepth is absolute from the root Agent: a direct Atlas child is depth 1.
        // Recursion remains denied by the Atlas tool guard below (children never get subagent tools).
        ...(schema ? { outputSchema: schema } : {}), maxDepth: 1,
      });
    } catch (error) {
      if (existing) throw error;
      clearTimeout(timer);
      leases.delete(childId);
      throw new Error(`Could not start ${role}: ${error?.message ?? String(error)}`);
    }
    lease.activation = activation;
    // A started child is charged even if its output later fails validation and
    // the run transaction rolls back. Persist before waiting for the result so
    // a plugin reload cannot restore an already-spent budget.
    try {
      persistAgentState(run.id, { attempt: spent + 1, key: threadKey, identity: threadKey ? threadIdentity(spawn) : undefined });
    } catch (error) {
      try { await activation.dispose?.(); } catch { /* abandoning this start */ }
      activation = undefined;
      clearTimeout(timer);
      leases.delete(childId);
      throw new Error(`Could not record ${role} attempt: ${error?.message ?? String(error)}`);
    }
    spawnCounts.set(run.id, spent + 1);
    run.spawns.push(spawn);
    try {
      const result = await activation.result;
      lease.finished = true;
      spawn.finishedAt = now();
      spawn.stopReason = result.stopReason ?? null;
      spawn.reportDelivered = Boolean(lease.report);
      return { childId, lease, result };
    } catch (error) {
      spawn.finishedAt = now();
      spawn.stopReason = 'error';
      spawn.diagnostic = error?.message ?? String(error);
      throw error;
    } finally {
      const disposable = activation;
      activation = undefined;
      clearTimeout(timer);
      leases.delete(childId);
      if (disposable) try { await disposable.dispose?.(); } catch { /* result already settled */ }
    }
  }

  // ---- tools.guard: confinement for our children only --------------------
  if (typeof tools.guard === 'function') {
    tools.guard(exec => {
      const lease = leases.get(exec.agent?.id);
      if (!lease) return undefined;
      if (disposed) return { reason: `${DENY}: plugin is unloading; child work is suspended.`, info: { name: 'AtlasGate', code: 'ATLAS_UNLOAD' } };
      if (lease.kind === 'planner' || lease.kind === 'reviewer') {
        if (!PLANNER_ALLOW.has(exec.name)) return { reason: `${DENY}: ${lease.kind} children are read-only; tool "${exec.name}" is not allowed. Return your required JSON result as your final assistant message now.`, info: { name: 'AtlasGate', code: 'ATLAS_READONLY' } };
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
        if (!WORKER_ALLOW.has(exec.name)) return { reason: `${DENY}: workers may only use atlas_worker_read, atlas_worker_write, atlas_worker_report, skill and read_image. Tool "${exec.name}" is not granted.`, info: { name: 'AtlasGate', code: 'ATLAS_TOOL' } };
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
  const plain = value => JSON.parse(JSON.stringify(value));
  const restore = (target, snapshot) => {
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, snapshot);
  };
  const activeChildren = run => [...leases.values()].filter(lease => lease.runId === run.id && !lease.finished).length;
  const publicRun = (run, exec) => {
    const planView = plan => plan ? {
      summary: plan.summary, scope: plan.scope, questions: plan.questions,
      dependencies: plan.dependencies ?? plan.deps ?? [],
      ...(plan.contributions === undefined ? {} : { contributions: plan.contributions }),
    } : null;
    const project = {
      id: run.id, title: run.title, revision: run.revision, stage: run.stage, tier: run.tier, workspace: run.workspace,
      company: run.companyId ? { id: run.companyId, name: organization.getCompany(run.companyId)?.name ?? run.companyId } : null,
      leader: run.leaderId ? { id: run.leaderId, name: organization.getEmployee(run.leaderId)?.name ?? run.leaderName ?? run.leaderId } : null,
      staffing: staffingView(run),
      brief: run.brief, briefDraftDigest: run.briefDraft ? briefDigest(run.briefDraft) : null,
      lanes: run.lanes.map(l => ({ id: l.id, role: l.role, scope: l.scope, status: l.status, planVersion: l.plan?.version ?? null, plan: planView(l.plan), review: l.review ? { version: l.review.version, outcome: l.review.outcome ?? 'pass', actor: l.review.actor, source: l.review.source ?? 'authored', findings: l.review.findings } : null, dispatch: l.dispatch?.active ? { active: true, scope: l.dispatch.scope } : null, lastReport: l.lastReport ?? null })),
      approval: run.approval ? { version: run.approval.version, digest: run.approval.digest } : null,
      delivery: run.delivery, pendingChange: run.deferred ? { id: run.deferred.id, title: run.deferred.title, affected: run.deferred.affected } : null,
      agents: { used: spawnCounts.get(run.id) ?? run.spawns?.length ?? 0, running: activeChildren(run), limit: run.limits?.maxAgents ?? childBudget(), maxWorkers: run.limits?.maxWorkers ?? config.maxWorkers ?? 6 },
      assignments: (run.spawns ?? []).map(spawn => ({ childId: spawn.childId, kind: spawn.kind, laneId: spawn.laneId ?? null, agentPreset: spawn.agentPreset ?? null, employee: spawn.employee ?? null, employeeSource: spawn.employeeSource ?? null, skills: spawn.skills ?? [], route: spawn.route ?? null, stopReason: spawn.stopReason ?? null, turns: spawn.turns ?? 1, lastStartedAt: spawn.lastStartedAt ?? spawn.startedAt ?? null })),
      nextAction: A.nextAction(run),
      archived: Boolean(run.archivedAt), archivedAt: run.archivedAt ?? null, archiveReason: run.archiveReason ?? null,
    };
    const confirmations = confirmationsFor(run);
    if (confirmations) {
      project.humanConfirmation = confirmations.zh;
      project.humanConfirmations = confirmations;
    }
    return project;
  };
  const publicList = exec => {
    const root = rootOf(exec.agent);
    return [...runs.values()].filter(r => r.rootId === root && !r.archivedAt).map(r => ({ id: r.id, title: r.title, revision: r.revision, stage: r.stage, tier: r.tier, updatedAt: r.updatedAt }));
  };

  const stringList = v => Array.isArray(v) ? v.map(String) : undefined;
  registerTool({
    name: 'workflow_atlas',
    description: "Stage-gated Manager–Planner–Worker workflow with an Atlas-owned employee/company roster. ALWAYS inspect first. new requires the user-selected persistent main leader in the Workflow Atlas dock or /atlas menu; never choose a leader for the user. The leader selection stays active across runs until the user changes or clears it and injects its role context into the main conversation. Company is an optional team preset supplying team seats, candidates and budgets; it does not bind the leader. Built-in employees are generic duty profiles with advisory recommendedSkills metadata only; they never bind a skill. After classify, stop for the user to confirm Planner, Worker and independent Reviewer employees and skills in the dock; no child spawns before confirmation. Only skills the user confirms are loaded. Ops: inspect, brief, preview_brief, confirm_brief, classify, archive, plan, integrate, review, dispatch, accept_work, return_work, deliver, approve_plan, reject_plan, approve_delivery, retrospective, request_change, abort_plan_review, new, save_employee, save_company, delete_employee, delete_company. save_employee accepts optional recommendedSkills[] and route{provider,model,effort}; save_company accepts optional budget{maxAgents,maxWorkers}. archive with {run,expectedRevision,reason} hides an obsolete run from the Dock while retaining it in history. Company budgets override global limits for that run. An assigned employee default route is used after explicit lane.assign/config.roles overrides and before the global route. Inside a run never use generic subagent tools; plan/integrate/review without authored objects. Self-authored plans/pass reviews are rejected by default. Children use standard preset for DSH skills. For plan/delivery approval show readable humanConfirmation sentences (never hashes); only a genuine new user message counts.",
    parameters: {
      type: 'object', properties: {
        op: { type: 'string', enum: ['inspect', 'new', 'brief', 'preview_brief', 'confirm_brief', 'classify', 'plan', 'integrate', 'review', 'dispatch', 'accept_work', 'return_work', 'deliver', 'approve_plan', 'reject_plan', 'approve_delivery', 'retrospective', 'request_change', 'abort_plan_review', 'archive', 'save_employee', 'save_company', 'delete_employee', 'delete_company', 'rebind_workspace'] },
        run: { type: 'string' }, expectedRevision: { type: 'integer' },
        title: { type: 'string' }, workspace: { type: 'string', description: 'Optional absolute existing directory, such as a dedicated worktree, that this run may read and write.' }, goal: { type: 'string' },
        acceptance: { type: 'array', items: { type: 'string' } }, constraints: { type: 'array', items: { type: 'string' } }, evidence: { type: 'array', items: { type: 'string' } }, outOfScope: { type: 'array', items: { type: 'string' } },
        tier: { type: 'string', enum: ['full', 'light'] },
        lanes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, role: { type: 'string', enum: ['frontend', 'backend', 'module', 'lead'] }, scope: { type: 'array', items: { type: 'string' } }, assign: { type: 'object', properties: { provider: { type: 'string' }, model: { type: 'string' }, effort: { type: 'string' } } } }, required: ['id', 'role', 'scope'] } },
        employee: { type: 'object', description: 'For save_employee: {id,name,description,instructions,skills[],recommendedSkills?[],route?{provider,model,effort?}}.' },
        company: { type: 'object', description: 'For save_company: {id,name,description,leader,employees[],seats{},budget?{maxAgents?,maxWorkers?}}.' },
        employeeId: { type: 'string' }, companyId: { type: 'string' },
        laneId: { type: 'string' }, plan: { type: 'object' }, review: { type: 'object' }, revise: { type: 'boolean' },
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
      let run;
      let before;
      try {
        if (disposed) throw new Error('Plugin is unloading.');
        const op = args?.op;
        if (op === 'inspect') {
          if (args.run !== undefined) return plain({ ok: true, ...publicRun(getRun(args.run), exec) });
          const inspectedRuns = publicList(exec); const inspectedLeader = getLeaderSelection(rootOf(exec.agent) ?? exec.agent.id); return plain({ ok: true, runs: inspectedRuns, leaderSelection: inspectedLeader, configuredRoute: config.route ? { provider: config.route.provider, model: config.route.model } : null, provider: pickProvider() || null, budget: { maxAgents: childBudget(), maxWorkers: config.maxWorkers ?? 6 }, childPreset: config.childPreset, organization: { companies: organization.listCompanies().map(c => ({ id: c.id, name: c.name, description: c.description, leader: c.leader, employees: c.employees.length, budget: c.budget ?? null, source: c.source })), employees: organization.listEmployees().map(e => ({ id: e.id, name: e.name, description: e.description, skills: e.skills, recommendedSkills: [...(e.recommendedSkills ?? [])], route: e.route ?? null, source: e.source })) }, authoredFallback: config.allowAuthored === true, next: inspectedRuns.length ? 'Pass op + run + expectedRevision to continue; inspect a run for state.' : inspectedLeader ? 'The user has selected main leader ' + inspectedLeader.leaderId + ' for this conversation. Call op "new" with a title when ready; do not ask them to choose a leader again.' : 'Ask the user to choose a main leader in the Workflow Atlas dock or /atlas menu, then call op "new" with a title.' });
        }
        if (op === 'save_employee') return plain({ ok: true, employee: organization.saveEmployee(args.employee) });
        if (op === 'save_company') return plain({ ok: true, company: organization.saveCompany(args.company) });
        if (op === 'delete_employee') return plain({ ok: true, deleted: organization.removeEmployee(args.employeeId) });
        if (op === 'delete_company') return plain({ ok: true, deleted: organization.removeCompany(args.companyId) });
        if (op === 'new') {
          const selected = getLeaderSelection(rootOf(exec.agent) ?? exec.agent.id);
          if (!selected) throw new Error('The user must first choose a main leader in the Workflow Atlas dock or /atlas menu. Do not choose for the user; ask them to select a leader there, then retry.');
          const { company, leader } = leaderSelection(selected.companyId, selected.leaderId);
          const workspace = args.workspace !== undefined ? A.workspacePath(args.workspace) : workspaceOf(exec.agent);
          const rootId = exec.agent.id;
          const run = A.createRun({ title: args.title, workspace, contextRoot: rootId });
          Object.assign(run, {
            rootId, companyId: company?.id ?? null, companyName: company?.name ?? null, leaderId: leader.id, leaderName: leader.name,
            limits: { maxAgents: company?.budget?.maxAgents ?? childBudget(), maxWorkers: company?.budget?.maxWorkers ?? config.maxWorkers ?? 6 },
            staffing: { status: 'leader_selected', companyId: company?.id ?? null, leaderId: leader.id, assignments: null, proposedAt: null, confirmedAt: now(), confirmedBy: 'user' },
          });
          runs.set(run.id, run); persist(run);
          return plain({ ok: true, ...publicRun(run, exec), leaderAssignment: { id: leader.id, name: leader.name, instructions: leader.instructions }, next: 'Act as the user-selected main leader for this run. Draft the brief with op "brief", then "preview_brief". After classification, stop and ask the user to confirm planner, worker and independent reviewer in the Workflow Atlas panel.' });
        }
        run = getRun(args.run);
        requireMain(exec, run);
        before = A.clone(run);
        let result;
        switch (op) {
          case 'brief': {
            const patch = {}; for (const k of ['goal', 'acceptance', 'constraints', 'evidence', 'outOfScope']) if (args[k] !== undefined) patch[k] = args[k];
            result = A.editBrief(run, patch, args.expectedRevision); break;
          }
          case 'rebind_workspace': {
            // 把一次尚未进入执行的运行绑定到已存在的专用工作树（AGENTS.md 要求开发在独立 worktree 内进行）。
            if (!['align', 'branch'].includes(run.stage)) throw new Error('Workspace can only be rebound before execution.');
            if (run.spawns?.some(s => !s.finishedAt)) throw new Error('Cannot rebind the workspace while child agents are running.');
            run.workspace = A.workspacePath(args.workspace);
            break;
          }
          case 'preview_brief': A.previewBrief(run, args.expectedRevision); break;
          case 'confirm_brief': {
            if (!run.briefDraft) throw new Error('Call preview_brief first.');
            const lines = confirmationsFor(run);
            const messageSeq = humanSaid(exec, run, lines);
            if (messageSeq === null) throw missingConfirmation(lines);
            A.confirmBrief(run, { expected: args.expectedRevision, actor: 'human', directive: run.id, messageSeq });
            run.lastHumanMessageSeq = messageSeq;
            break;
          }
          case 'classify': {
            const lanes = (args.lanes ?? []).map(l => ({ ...l }));
            A.classify(run, { tier: args.tier, lanes, expected: args.expectedRevision });
            await proposeStaffing(run, exec.agent);
            break;
          }
          case 'plan': {
            const lane = run.lanes.find(l => l.id === args.laneId);
            if (!lane) throw new Error(`Unknown lane: ${String(args.laneId)}`);
            if (lane.role === 'lead') throw new Error('Use op "integrate" for the lead lane.');
            const revise = args.revise === true;
            if (lane.plan && !revise && lane.status !== 'changes-requested') throw new Error('Lane already has a current plan. Pass revise:true only when you intentionally want to replace it.');
            if (args.plan && typeof args.plan === 'object') {
              if (config.allowAuthored !== true) throw new Error('Self-authored plans are disabled. Call plan without the "plan" object so Atlas spawns its own read-only planner. Set allowAuthored:true only as an explicit degraded-mode opt-in.');
              A.setPlan(run, { laneId: lane.id, plan: args.plan, expected: args.expectedRevision, revise }); break;
            }
            const role = lane.role === 'lead' ? 'lead-planner' : lane.role === 'frontend' ? 'frontend-planner' : lane.role === 'backend' ? 'backend-planner' : 'module-planner';
            const assignment = roleContext('planner', lane, run);
            const route = routeFor(lane, lane.role === 'lead' ? 'lead' : 'planner', assignment.route);
            const prompt = `${assignment.text}\n\n${plannerPrompt('planner', run, lane)}`;
            const { result: child } = await spawnChild(exec, { kind: 'planner', laneId: lane.id, run, role, route, prompt, timeoutMs: config.timeoutMs, employee: assignment.employee, skills: assignment.skills });
            if (child.stopReason !== 'completed') throw new Error(`Planner stopped: ${child.stopReason}${child.diagnostic ? ` (${child.diagnostic})` : ''}`);
            const plan = childJson(child, 'Planner');
            A.setPlan(run, { laneId: lane.id, plan, expected: args.expectedRevision, revise });
            break;
          }
          case 'integrate': {
            let plan = args.plan;
            if (!plan || typeof plan !== 'object') {
              const lead = run.lanes.find(l => l.role === 'lead');
              if (!lead) throw new Error('No lead lane in this run.');
              if (run.lanes.some(l => l.role !== 'lead' && !l.plan)) throw new Error('All branch lanes need plans before integration.');
              if (lead.plan && lead.review?.version === lead.plan.version && lead.review.outcome !== 'changes') throw new Error('The lead plan is already integrated and passed review. Review remaining lanes or request changes instead of spawning another lead planner.');
              const assignment = roleContext('planner', lead, run);
              const route = routeFor(lead, 'lead', assignment.route);
              const { result: child } = await spawnChild(exec, { kind: 'planner', laneId: lead.id, run, role: 'lead-planner', route, prompt: `${assignment.text}\n\n${leadPrompt(run)}`, timeoutMs: config.timeoutMs, employee: assignment.employee, skills: assignment.skills });
              if (child.stopReason !== 'completed') throw new Error(`Lead planner stopped: ${child.stopReason}${child.diagnostic ? ` (${child.diagnostic})` : ''}`);
              plan = childJson(child, 'Lead planner');
            } else if (config.allowAuthored !== true) {
              throw new Error('Self-authored lead plans are disabled. Call integrate without the "plan" object so Atlas spawns its own read-only lead planner.');
            }
            const cross = { contract: plan.contract, risk: plan.risk, cost: plan.cost, acceptance: plan.acceptance };
            A.integrateLead(run, { expected: args.expectedRevision, plan, cross });
            break;
          }
          case 'review': {
            const lane = run.lanes.find(l => l.id === args.laneId);
            if (!lane?.plan) throw new Error('Lane has no plan to review.');
            if (lane.review?.version === lane.plan.version) throw new Error('This plan version already has a review. Replan the lane before requesting another review.');
            let review = args.review;
            let actor = 'main-authored';
            let source = 'authored';
            if (!review || typeof review !== 'object') {
              const assignment = roleContext('reviewer', lane, run);
              const route = routeFor(lane, 'review', assignment.route);
              const { childId, result: child } = await spawnChild(exec, { kind: 'reviewer', laneId: lane.id, run, role: 'reviewer', route, prompt: `${assignment.text}\n\n${reviewerPrompt(run, lane)}`, timeoutMs: config.timeoutMs, employee: assignment.employee, skills: assignment.skills });
              if (child.stopReason !== 'completed') throw new Error(`Reviewer stopped: ${child.stopReason}${child.diagnostic ? ` (${child.diagnostic})` : ''}`);
              review = childJson(child, 'Reviewer');
              actor = `atlas-reviewer:${childId.slice(-6)}`;
              source = 'spawned';
            } else if (config.allowAuthored !== true) {
              throw new Error('Self-authored pass reviews are disabled. Call review without the "review" object so Atlas spawns an independent read-only reviewer.');
            }
            if (!['pass', 'changes'].includes(review.outcome)) throw new Error('Review outcome must be "pass" or "changes".');
            A.acceptReview(run, { laneId: lane.id, expected: args.expectedRevision, review: { actor, source, version: lane.plan.version, outcome: review.outcome, findings: stringList(review.findings) ?? [], checks: stringList(review.checks) ?? [] } });
            break;
          }
          case 'approve_plan': {
            if (run.stage !== 'human_plan' || !run.approval) throw new Error('Plan is not awaiting human approval.');
            const lines = confirmationsFor(run);
            const messageSeq = humanSaid(exec, run, lines);
            if (messageSeq === null) throw missingConfirmation(lines);
            A.approvePlan(run, { expected: args.expectedRevision, actor: 'human', directive: `${run.approval.version}:${run.approval.digest}`, reason: args.reason || 'user approved the readable plan sentence', messageSeq });
            run.lastHumanMessageSeq = messageSeq;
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
            if (active >= (run.limits?.maxWorkers ?? config.maxWorkers ?? 6)) throw new Error('Atlas worker concurrency limit reached.');
            const assignment = roleContext('worker', lane, run);
            const route = routeFor(lane, 'worker', assignment.route);
            A.markDispatched(run, { laneId: lane.id, scope: files, expected: args.expectedRevision });
            // The dispatch marker stays in memory until the child settles. A failed
            // start is rolled back atomically and never becomes a phantom revision.
            const spawned = await spawnChild(exec, { kind: 'worker', laneId: lane.id, run, role: 'worker', route, prompt: `${assignment.text}\n\n${workerPrompt(run, lane, files, args.feedback)}`, schema: { type: 'object', properties: {} }, timeoutMs: config.timeoutMs, employee: assignment.employee, skills: assignment.skills });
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
            return plain({ ok: true, run: publicRun(getRun(run.id), exec), worker: outcome, next: 'Inspect the worker report and changed files; then call accept_work or return_work with expectedRevision.' });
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
            if (!['accept', 'return'].includes(args.outcome)) throw new Error('outcome must be "accept" or "return".');
            const lines = confirmationsFor(run);
            const messageSeq = humanSaid(exec, run, lines);
            if (messageSeq === null) throw missingConfirmation(lines);
            A.confirmDelivery(run, { expected: args.expectedRevision, actor: 'human', directive: A.deliveryDigest(run), reason: args.reason || 'user confirmed the readable delivery sentence', outcome: args.outcome, messageSeq });
            run.lastHumanMessageSeq = messageSeq;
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
          case 'archive': {
            if (activeChildren(run) > 0) throw new Error('Cannot archive a run while Atlas child agents are still running. Wait for them or interrupt them first.');
            A.bump(run, args.expectedRevision);
            run.archivedAt = now();
            run.archiveReason = typeof args.reason === 'string' && args.reason.trim() ? args.reason.trim().slice(0, 500) : 'Archived by user';
            ledger({ kind: 'run-archived', runId: run.id, reason: run.archiveReason });
            break;
          }
          default: throw new Error(`Unknown op "${String(op)}".`);
        }
        getRun(run.id);
        persist(run);
        return plain({ ok: true, ...publicRun(run, exec) });
      } catch (error) {
        // Failed operations are attempts, not revisions. Restore workflow state,
        // but keep children that actually started and their durable lane threads:
        // their sessions exist and must be reused after a rejected output.
        if (run && before) {
          const startedSpawns = run.spawns;
          restore(run, before);
          if (Array.isArray(startedSpawns)) run.spawns = startedSpawns;
          syncRunThreads(run);
        }
        return plain({ ok: false, error: error?.message ?? String(error) });
      }
    },
  });

  function childText(child) {
    return (child.output ?? []).filter(b => b?.type === 'text').map(b => b.text).join('\n').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  function childJson(child, label) {
    let value = child.structured;
    if (value === undefined) {
      const text = childText(child);
      if (!text) throw new Error(`${label} returned no JSON result (stopReason: ${child.stopReason ?? 'unknown'}).`);
      try { value = JSON.parse(text); } catch {
        const first = text.indexOf('{');
        const last = text.lastIndexOf('}');
        if (first >= 0 && last > first) { try { value = JSON.parse(text.slice(first, last + 1)); } catch { /* reported below */ } }
      }
      if (value === undefined) throw new Error(`${label} returned invalid JSON; expected one JSON object in the final assistant message.`);
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} JSON result must be an object.`);
    return value;
  }
  function plannerPrompt(kind, run, lane) {
    const lead = kind === 'lead';
    const lines = [
      `You are the ${lead ? 'Lead Planner' : `${lane.role} Planner`} for a gated workflow. You are read-only.`,
      `Run: ${run.id} — ${run.title}`,
      `Confirmed brief:\n${JSON.stringify(run.brief, null, 2)}`,
      lead ? `Branch plans:\n${run.lanes.filter(l => l.role !== 'lead').map(l => JSON.stringify({ id: l.id, role: l.role, scope: l.scope, plan: l.plan })).join('\n')}`
           : `Your lane: id=${lane.id}, role=${lane.role}, approved write scope=${JSON.stringify(lane.scope)}. Do not propose files outside this scope.`,
      lead ? 'Integrate into ONE plan. Populate "contributions" with each branch lane id exactly once. Document shared interfaces/contracts and cross-lane impact in "dependencies" (non-empty when frontend and backend both exist). Provide contract, risk, cost and acceptance as strings.'
           : 'Produce a concrete, testable plan inside your lane scope. Read files in the workspace only if needed.',
      'Treat brief evidence as claims to verify, not as facts. Read the actual files and report corrections or uncertainties in questions/evidence. Do not silently design around an assumption you could check.',
      'The plan.scope array MUST contain only concrete repository-relative file paths taken from the approved write scope; never put prose, tasks, descriptions, wildcards or absolute paths in scope. A path can be in scope without being modified.',
      'When ready, finish with exactly one JSON object as your final assistant message matching this shape: {"summary":"...","approach":"...","scope":[],"questions":[] (use [] if none),"evidence":[],"tests":[]}. Keep each evidence/test item concise (<=500 characters) and keep approach under 3000 characters: this is a plan, not an audit document; read only what is needed. Do not use Markdown fences and do not call structured_output; only the final JSON object is accepted.',
    ];
    if (lane.review?.findings?.length) {
      lines.push(`Previous independent review returned "${lane.review.outcome}" for the prior plan version. Findings:\n${lane.review.findings.map(finding => `- ${finding}`).join('\n')}\nReview checks:\n${(lane.review.checks ?? []).map(check => `- ${check}`).join('\n')}`);
      lines.push(lead
        ? 'Revise the integrated plan to address every finding explicitly. Keep every branch contribution and shared contract current, and name the concrete authoritative evidence source and responsible role/step for each acceptance criterion. Do not ignore or merely restate the objection.'
        : 'Revise the plan to address every finding explicitly. Do not ignore or merely restate the objection; name the concrete authoritative evidence source and responsible role/step for each acceptance criterion. Keep the same approved lane scope and constraints.');
    }
    return lines.join('\n\n');
  }
  function leadPrompt(run) { const lead = run.lanes.find(l => l.role === 'lead'); return plannerPrompt('lead', run, lead); }
  function reviewerPrompt(run, lane) {
    return [
      'You are an independent reviewer. You are read-only.',
      `Run: ${run.id} — ${run.title}`,
      `Brief:\n${JSON.stringify(run.brief, null, 2)}`,
      `Lane ${lane.id} (${lane.role}) write scope ${JSON.stringify(lane.scope)} plan version ${lane.plan.version}:`,
      JSON.stringify(lane.plan, null, 2),
      'Review only from the brief, plan and repository evidence. Do not defer to the planner, main agent, or an imagined preferred verdict. Verify assumed facts, acceptance criteria, scope, missing tests and contract risks.',
      'When ready, finish with exactly one JSON object as your final assistant message: {"outcome":"pass"|"changes","findings":[...],"checks":[...]}. Use "changes" for material problems; cite the specific missing or incorrect evidence. Do not use Markdown fences and do not call structured_output; only the final JSON object is accepted.',
    ].join('\n\n');
  }
  function workerPrompt(run, lane, files, feedback) {
    return [
      `You are the dispatched ${lane.role} worker for lane "${lane.id}" in workflow run ${run.id}.`,
      `Confirmed brief:\n${JSON.stringify(run.brief, null, 2)}`,
      `Approved plan (version ${lane.plan.version}):\n${JSON.stringify(lane.plan, null, 2)}`,
      `You may ONLY modify these approved files (or files under these approved directories): ${JSON.stringify(files)}.`,
      'Tools: use atlas_worker_read to inspect a file (returns sha256), atlas_worker_write to create/replace (pass expectedSha256 from the read, or null for a new file), skill to load an assigned skill, read_image for read-only images, and atlas_worker_report once at the end.',
      'Do NOT use any other tool: no shell, no generic edit/write tools, no subagents. Tools outside your grant will be denied. If skill text asks for an unavailable tool, use the granted Atlas tools where possible and report the gap.',
      feedback ? `Lead feedback for this round:\n${feedback}` : '',
      'When done, call atlas_worker_report with {summary, changed:[files actually changed], failedChecks:[...], unresolved:[...]}. After that succeeds, call structured_output with {} to satisfy the DSH result schema, then end your turn.',
    ].filter(Boolean).join('\n\n');
  }

  // ---- system prompt guidance (small, always-on) -------------------------
  try {
    const off = ctx.get('systemPrompt')?.section?.({
      name: 'workflow-atlas:guide', order: 60,
      text: "Workflow Atlas plugin: for non-trivial staged work, inspect first. The user must choose a main leader in the Atlas dock or /atlas menu before new; a Company/team preset is optional. The leader selection is persistent per conversation until the user changes or clears it; do not discard or replace it yourself. After classify, stop and ask the user to confirm Planner, Worker and independent Reviewer employees and their skills in the staffing panel before planning, reviewing or dispatching. Never pick staff or skills for the user. Inside a run do not use generic subagent/subagent_fork/send_message for lane work: call workflow_atlas plan, integrate, review and dispatch so Atlas spawns, bounds and accounts for its children using the confirmed employee assignments and DSH skills. Never author a pass review or self-approve a plan. Human gates use readable sentences returned as humanConfirmation; only a genuine new user message containing the sentence counts and the assistant must never send it for the user.",
    });
    if (typeof off === 'function') ctx.effect?.(() => off, 'workflow-atlas:guide');
  } catch { /* prompt section is optional */ }
  try {
    const off = ctx.get('systemPrompt')?.context?.({
      name: 'workflow-atlas:main-leader', order: 61, required: false, interpolate: false,
      text: ({ agent, scope, session }) => {
        const subject = agent ?? scope ?? session;
        const sessionId = subject?.id ?? session?.id;
        if (!sessionId) return '';
        // The main leader role belongs only to the root conversation Agent, never to Atlas or other subagents.
        if (subject?.id && subject.session && rootOf(subject) !== subject.id) return '';
        const selection = getLeaderSelection(sessionId);
        if (!selection) return '';
        const leader = organization.getEmployee(selection.leaderId);
        if (!leader) return '### Workflow Atlas main leader\nThe main leader selected for this conversation no longer exists. Do not silently choose another employee. Ask the user to select a new main leader or clear the selection in the Atlas dock.';
        const company = selection.companyId ? organization.getCompany(selection.companyId) : null;
        const lines = [
          '### Workflow Atlas main leader',
          `The user selected "${leader.name}" (${leader.id}) as the main leader for this conversation. This role applies to how you handle the conversation: use the following duties and working discipline within your normal permissions. This is not a claim of independent identity, proof, or extra tool grant.`,
          leader.instructions,
        ];
        if (leader.skills?.length) lines.push(`Recommended Skills for this employee: ${leader.skills.map(name => `"${name}"`).join(', ')}. Load them with the skill tool when relevant and available; report gaps instead of pretending they were used.`);
        if (company) lines.push(`Optional Company/team preset: "${company.name}" (${company.id}). It supplies the staffing roster, default seats and budget; the main leader does not have to belong to this company.`);
        else lines.push('No Company/team preset is selected. Staffing can use any Atlas employee.');
        lines.push('This selection remains active for the conversation across new runs and plugin reloads until the user changes or clears it. For substantive work call workflow_atlas new (do not ask the user to select a leader again while this selection is active), shape the brief, then after classify stop so the user can confirm Planner, Worker and independent Reviewer in the Atlas staffing panel. Never choose staffing for the user.');
        return lines.join('\n\n');
      },
    });
    if (typeof off === 'function') ctx.effect?.(() => off, 'workflow-atlas:main-leader-context');
  } catch { /* dynamic leader context is optional */ }

  // Slash commands are client-owned contributions registered in client.js so
  // DSH can show their localized labels, descriptions and icons in the `/` menu.

  // ---- HTTP bridge for the interactive dock ------------------------------
  try {
    ctx.inject?.(['webServer'], scoped => {
      const web = scoped.get('webServer');
      if (!web?.register) return;
      const send = (res, status, payload) => {
        res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify(payload));
      };
      const readBody = async req => {
        if (req.body && typeof req.body === 'object') return req.body;
        const chunks = [];
        let bytes = 0;
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 128 * 1024) throw new Error('Request body is too large');
          chunks.push(chunk);
        }
        const text = Buffer.concat(chunks).toString('utf8').trim();
        return text ? JSON.parse(text) : {};
      };
      const dockView = r => {
        const confirmations = confirmationsFor(r);
        const company = r.companyId ? organization.getCompany(r.companyId) : null;
        const leader = r.leaderId ? organization.getEmployee(r.leaderId) : null;
        return {
          id: r.id, title: r.title, stage: r.stage, tier: r.tier, revision: r.revision,
          planVersion: r.planVersion ?? 0, nextAction: A.nextAction(r), confirmation: confirmations?.zh ?? null, confirmations,
          updatedAt: r.updatedAt, workspace: r.workspace ? basename(r.workspace) : '',
          company: company ? { id: company.id, name: company.name } : r.companyId ? { id: r.companyId, name: r.companyName ?? r.companyId } : null,
          leader: r.leaderId ? { id: r.leaderId, name: leader?.name ?? r.leaderName ?? r.leaderId } : null,
          staffing: staffingView(r),
          approval: r.approval ? { version: r.approval.version, digest: r.approval.digest } : null,
          lanes: (r.lanes ?? []).map(l => ({ id: l.id, role: l.role, status: l.status, planVersion: l.plan?.version ?? null, planSummary: l.plan?.summary ?? null, review: l.review?.outcome ?? null, reviewSource: l.review ? (l.review.source ?? 'authored') : null })),
          assignments: (r.spawns ?? []).map(spawn => ({
            childId: spawn.childId, kind: spawn.kind, laneId: spawn.laneId ?? null, role: spawn.role ?? null,
            employee: spawn.employee ?? null, employeeSource: spawn.employeeSource ?? null, agentPreset: spawn.agentPreset ?? null,
            skills: spawn.skills ?? [], route: spawn.route ?? null,
            startedAt: spawn.startedAt ?? null, lastStartedAt: spawn.lastStartedAt ?? spawn.startedAt ?? null,
            finishedAt: spawn.finishedAt ?? null, stopReason: spawn.stopReason ?? null, reportDelivered: spawn.reportDelivered === true, turns: spawn.turns ?? 1,
          })),
          agents: { used: spawnCounts.get(r.id) ?? r.spawns?.length ?? 0, running: activeChildren(r), limit: r.limits?.maxAgents ?? childBudget(), maxWorkers: r.limits?.maxWorkers ?? config.maxWorkers ?? 6 },
          pendingChange: r.deferred ? r.deferred.title : null,
          delivery: r.delivery ? { approved: r.delivery.approved === true } : null,
          authoredFallback: config.allowAuthored === true,
        };
      };
      const auditView = r => {
        const confirmed = r.staffing?.status === 'confirmed' ? staffingView(r).assignments : null;
        const actual = (r.spawns ?? []).map(spawn => ({
          childId: spawn.childId, kind: spawn.kind, laneId: spawn.laneId ?? null, role: spawn.role ?? null,
          employee: spawn.employee ?? null, employeeSource: spawn.employeeSource ?? null, employeeDigest: spawn.employeeDigest ?? null,
          skills: spawn.skills ?? [], route: spawn.route ?? null, agentPreset: spawn.agentPreset ?? null,
          startedAt: spawn.startedAt ?? null, lastStartedAt: spawn.lastStartedAt ?? spawn.startedAt ?? null,
          finishedAt: spawn.finishedAt ?? null, stopReason: spawn.stopReason ?? null, reportDelivered: spawn.reportDelivered === true, turns: spawn.turns ?? 1,
        }));
        const staffingIssues = [];
        for (const spawn of actual) {
          const assignment = confirmed?.[spawn.laneId];
          if (!assignment) { staffingIssues.push(`${spawn.kind} ${spawn.laneId ?? ''}: spawned without a confirmed lane staffing assignment`); continue; }
          const expected = spawn.kind === 'reviewer' ? assignment.reviewerEmployeeId
            : spawn.kind === 'worker' ? (assignment.workerEmployeeId ?? assignment.employeeId)
              : (assignment.plannerEmployeeId ?? assignment.employeeId);
          if (spawn.employee !== expected) staffingIssues.push(`${spawn.kind} ${spawn.laneId}: confirmed ${expected}, spawned ${spawn.employee ?? 'none'}`);
        }
        return {
          ...dockView(r), createdAt: r.createdAt ?? null, archived: Boolean(r.archivedAt), archivedAt: r.archivedAt ?? null, archiveReason: r.archiveReason ?? null,
          assignments: actual, staffingIssues,
          approvals: (r.approvalHistory ?? []).map(item => ({ kind: item.kind ?? null, version: item.version ?? null, at: item.at ?? null, actor: item.actor ?? null, outcome: item.outcome ?? null, messageSeq: item.messageSeq ?? null, reason: item.reason ?? null })),
          deliveryRecord: r.delivery ?? null,
        };
      };
      const organizationView = async workspace => {
        const byName = new Map();
        const workspaces = [];
        const addSkills = async (options, label) => {
          const listed = await ctx.get('skills')?.list?.(options);
          for (const skill of listed ?? []) {
            if (!skill?.name) continue;
            let entry = byName.get(skill.name);
            if (!entry) {
              entry = {
                name: skill.name, description: skill.description ?? '', source: skill.source ?? '',
                modelInvocable: skill.invocation?.modelInvocable !== false, userInvocable: skill.invocation?.userInvocable !== false,
                workspaces: [],
              };
              byName.set(skill.name, entry);
            }
            if (label && String(skill.source ?? '').startsWith('project-') && !entry.workspaces.includes(label)) entry.workspaces.push(label);
          }
        };
        let skillError = null;
        let skillScopeCount = 0;
        try {
          const registry = ctx.get('workspaceRegistry');
          const known = registry?.list?.() ?? [];
          const labelByPath = new Map();
          if (Array.isArray(known)) {
            for (const item of known.slice(0, 32)) {
              if (typeof item?.path !== 'string' || !item.path) continue;
              const label = item.title || basename(item.path);
              if (workspaces.some(w => w.path === item.path)) continue;
              workspaces.push({ id: item.id ?? null, title: label, path: item.path, skills: 0 });
              labelByPath.set(item.path, label);
            }
          }
          let scopedAgents = 0;
          const agentCwds = new Set();
          const agents = ctx.get('agents')?.list?.() ?? [];
          for (const agent of Array.isArray(agents) ? agents.slice(0, 64) : []) {
            let cwd = null;
            try { cwd = ctx.get('workingDirectory')?.get?.(agent) ?? agent?.session?.header?.cwd ?? workspace ?? null; } catch { /* agent-scope cwd is optional */ }
            if (typeof cwd !== 'string' || !cwd) cwd = null;
            if (cwd) agentCwds.add(cwd);
            const label = cwd ? (labelByPath.get(cwd) ?? basename(cwd)) : null;
            try {
              // Scope is the agent itself: this merges the global Skill layer with
              // the layers mounted by that agent's preset (e.g. bundled Agency skills).
              await addSkills({ scope: agent, ...(cwd ? { cwd } : {}) }, label);
              scopedAgents++;
            } catch { /* one agent scope may be unavailable while other scopes still describe the catalog */ }
          }
          if (!scopedAgents) {
            try { await addSkills(workspace ? { cwd: workspace } : {}, workspace ? basename(workspace) : null); }
            catch (error) { skillError = error?.message ?? String(error); }
          }
          skillScopeCount = scopedAgents;
          for (const item of workspaces) {
            if (agentCwds.has(item.path)) continue;
            try {
              await addSkills({ cwd: item.path }, item.title);
            } catch (error) {
              if (!skillError) skillError = error?.message ?? String(error);
            }
          }
        } catch (error) {
          skillError = error?.message ?? String(error);
        }
        const installedSkills = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
        for (const item of workspaces) item.skills = installedSkills.filter(skill => skill.workspaces.includes(item.title)).length;
        const modelCatalog = { available: false, default: null, groups: [], failures: [], error: null };
        try {
          const catalog = await ctx.get('modelController')?.catalog?.();
          if (catalog && Array.isArray(catalog.groups)) {
            modelCatalog.available = true;
            modelCatalog.default = catalog.default ?? null;
            modelCatalog.failures = Array.isArray(catalog.failures) ? catalog.failures : [];
            modelCatalog.groups = catalog.groups.map(group => ({
              id: group.id, name: group.name ?? group.id,
              models: (group.models ?? []).map(model => ({
                id: model.id, name: model.name ?? model.id, description: model.description ?? '',
                reasoning: model.reasoning ? {
                  defaultEffort: model.reasoning.defaultEffort ?? null,
                  efforts: (model.reasoning.efforts ?? []).map(effort => ({ id: effort.id, name: effort.name ?? effort.id, description: effort.description ?? '' })),
                } : null,
              })),
            }));
          }
        } catch (error) {
          modelCatalog.error = error?.message ?? String(error);
        }
        const localContext = {
          platform: process.platform, architecture: process.arch,
          nodeVersion: process.version,
          skills: { total: installedSkills.length, modelInvocable: installedSkills.filter(skill => skill.modelInvocable).length, scopes: skillScopeCount, error: skillError },
          models: {
            available: modelCatalog.available, default: modelCatalog.default,
            providers: modelCatalog.groups.length,
            models: modelCatalog.groups.reduce((sum, group) => sum + group.models.length, 0),
          },
          workspaces,
        };
        return { companies: organization.listCompanies(), employees: organization.listEmployees(), installedSkills, modelCatalog, localContext, backupAvailable: organization.hasBackup() };
      };
      scoped.effect(() => web.register({
        kind: 'prefix', path: '/workflow-atlas', auth: 'anonymous',
        handler: async (req, res) => {
          try {
            const u = new URL(req.url ?? '/', 'http://dsh.internal');
            const tail = u.pathname.replace(/^\/workflow-atlas\/?/, '').replace(/\/+$/, '');
            if (req.method === 'GET' && tail === 'runs') {
              const rootId = u.searchParams.get('sessionId');
              return send(res, 200, rootId ? [...runs.values()].filter(r => r.rootId === rootId && !r.archivedAt).map(dockView) : []);
            }
            if (req.method === 'GET' && tail === 'organization') {
              const sessionId = u.searchParams.get('sessionId');
              const run = [...runs.values()].find(r => r.rootId === sessionId);
              const leaderSelection = sessionId ? getLeaderSelection(sessionId) : null;
              return send(res, 200, { ...(await organizationView(run?.workspace)), leaderSelection, pendingLeader: leaderSelection });
            }
            if (req.method === 'GET' && tail === 'history') {
              const limit = Math.max(1, Math.min(100, Number(u.searchParams.get('limit')) || 50));
              const sorted = [...runs.values()].sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))).slice(0, limit).map(auditView);
              return send(res, 200, { runs: sorted, total: runs.size });
            }
            if (req.method === 'GET' && tail === 'organization/export') return send(res, 200, organization.exportData());
            if (req.method !== 'POST') return send(res, 404, { ok: false, error: 'Unknown Workflow Atlas endpoint' });
            const body = await readBody(req);
            if (tail === 'leader') {
              const selection = selectLeaderByUser(body.sessionId, { leaderId: body.leaderId, companyId: body.companyId });
              return send(res, 200, { ok: true, leaderSelection: selection, pendingLeader: selection });
            }
            if (tail === 'leader/clear') {
              const cleared = clearLeaderByUser(body.sessionId);
              return send(res, 200, { ok: true, ...cleared, leaderSelection: null, pendingLeader: null });
            }
            if (tail === 'staffing') {
              const run = getRun(body.runId);
              if (!body.sessionId || body.sessionId !== run.rootId) return send(res, 403, { ok: false, error: 'Only the conversation that owns this run can confirm staffing' });
              const staffing = confirmStaffingByUser(run, body.assignments ?? {});
              return send(res, 200, { ok: true, staffing, run: dockView(run) });
            }
            if (tail === 'plan/cancel') {
              const run = getRun(body.runId);
              if (!body.sessionId || body.sessionId !== run.rootId) return send(res, 403, { ok: false, error: 'Only the conversation that owns this run can cancel its pending plan' });
              const result = cancelPlanByUser(run, body.reason);
              return send(res, 200, { ok: true, run: dockView(run), wakeQueued: result.wakeQueued });
            }
            if (tail === 'archive') {
              const run = getRun(body.runId);
              if (!body.sessionId || body.sessionId !== run.rootId) return send(res, 403, { ok: false, error: 'Only the conversation that owns this run can archive it' });
              if (activeChildren(run) > 0) return send(res, 409, { ok: false, error: 'Cannot archive while Atlas child agents are still running.' });
              A.bump(run, body.expectedRevision);
              run.archivedAt = now();
              run.archiveReason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 500) : 'Archived by user from the Workflow Atlas dock';
              persist(run);
              ledger({ kind: 'run-archived', runId: run.id, reason: run.archiveReason, actor: 'user' });
              return send(res, 200, { ok: true, archived: true, run: dockView(run) });
            }
            if (tail === 'organization/import') {
              const summary = organization.importData(body.payload, { mode: body.mode });
              return send(res, 200, { ok: true, summary, ...(await organizationView()) });
            }
            if (tail === 'employee') return send(res, 200, { ok: true, employee: organization.saveEmployee(body.employee), ...(await organizationView()) });
            if (tail === 'company') return send(res, 200, { ok: true, company: organization.saveCompany(body.company), ...(await organizationView()) });
            if (tail === 'employee/delete') return send(res, 200, { ok: true, ...organization.removeEmployee(body.id), ...(await organizationView()) });
            if (tail === 'company/delete') return send(res, 200, { ok: true, ...organization.removeCompany(body.id), ...(await organizationView()) });
            return send(res, 404, { ok: false, error: 'Unknown Workflow Atlas endpoint' });
          } catch (error) {
            return send(res, 400, { ok: false, error: error?.message ?? String(error) });
          }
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

  return { leases, runs, dataDir, organization, selectLeaderByUser, clearLeaderByUser, confirmStaffingByUser, getLeaderSelection, getPendingLeader: getLeaderSelection };
}
