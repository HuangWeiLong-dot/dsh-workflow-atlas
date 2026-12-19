# Workflow Atlas (DSH plugin)

A DeepSeek Harness (DSH) Host+Client plugin that turns the *Manager–Planner–Worker with stage gates and reflective evolution* diagram into an executable, cooperative workflow gate.

## What it implements

| Diagram stage | Implementation |
|---|---|
| 01 ALIGN — brief confirmed by human | `align`: `brief` → `preview_brief` → user sends `[atlas-human:brief] <runId> <digest>` → `confirm_brief` |
| 02 PLAN — Frontend / Backend / Module planners, Lead integrates | `classify` (tier `full` with `lead` lane, or `light` with one lane) → `plan` (spawns a read-only planner child, or accepts an authored plan) → `integrate` for Lead (must list each branch in `contributions` and document cross-lane contracts) |
| 03 APPROVE — Main pre-review, human final approval | `review` (independent read-only reviewer child or authored review) → when every lane has a passing current review, an approval digest is frozen → user sends `[atlas-human:plan] <runId> <version> <digest>` → `approve_plan` |
| 04 ORCHESTRATE & HAND OFF — bounded workers | `dispatch` spawns a worker child whose tool grant is `atlas_worker_read/write/report` only; writes must be inside the dispatched scope with a fresh `expectedSha256`; `accept_work` / `return_work` decide |
| 05 DELIVER — human final acceptance | `deliver` freezes artifact + changed files + tests + evidence → user sends `[atlas-human:delivery] <runId> <digest>` → `approve_delivery` (`accept` or `return`) |
| 06 REVIEW & EVOLVE — retrospective, rules, SOP iteration | `retrospective` stores lessons, rules and actions in `run.retrospective`; `request_change` reopens only the affected lanes for a new plan version and fresh human approval |

Tools registered:

- `workflow_atlas` — the gated state machine (ops listed below).
- `atlas_worker_read`, `atlas_worker_write`, `atlas_worker_report` — reserved for delegated children; `tools.guard` denies them for other agents.
- Slash command `/atlas` — lists runs for the current conversation.
- Composer dock bar (slot `conversation.input.dock`) — shows active runs, current stage and the confirmation line to copy, polled from `/workflow-atlas/runs`.

## Install

This is a local bundle directory. In DSH Desktop: **Plugins → Add plugin**, and choose this `workflow-atlas` folder (or use the profile's plugin CLI, e.g. `dsh plugin --profile <profile> add <path>` — use whichever channel your DSH version documents). The bundle manifest is `package.json` with `dsh.bundle.patch` and `dsh.client`.

After install, enable the `workflow-atlas` row if it is not already active, then **start a new conversation** so the plugin's tools and prompt section are composed into the session.

## Configuration

Plugin row configuration (defaults shown in `cordis.patch.yml`):

```yaml
dataDir: ''            # empty → $DSH_HOME/workflow-atlas
route:                 # OPTIONAL default model route for planner/reviewer/worker children
  provider: xdpool-global
  model: deepseek-v4.1-flash
  # effort: high
roles: {}              # optional per-role overrides: planner, lead, review, worker
timeoutMs: 300000
maxWorkers: 6
provider: ''           # optional subagent provider name; by default tries spawn/local/in-process
```

- Without `route` (or `roles.*` or per-lane `assign`), `plan`/`integrate`/`review`/`dispatch` cannot spawn children and return a clear error; you can still drive the same gate with authored `plan` / `review` objects. Use your own currently available provider/model ids — the example is not a recommendation.
- Child agents are created with the built-in `minimal` preset plus `tools.guard` restrictions. Planners/reviewers are read-only (no write/edit/bash/subagents); workers may only call the three `atlas_worker_*` tools.

## State and persistence

- Runs are stored as JSON under `<dataDir>/runs/<runId>.json`; every revision is also appended under `<dataDir>/ledger/`; important transitions are journalled under `<dataDir>/ledger/`.
- Each run is bound to the creating root session (`rootId`); other conversations (and delegated children) cannot mutate it.
- Every mutation takes `expectedRevision`; stale revisions are rejected (`Revision conflict`).
- Active worker delegations are marked `returned` when the plugin unloads or restarts — a phantom "running" state is never resumed.

## Human gates

The assistant cannot approve on the user's behalf. `approve_plan`, `confirm_brief` and `approve_delivery` only succeed when the session's user-message log contains the exact confirmation line generated from the current revision/digest. The assistant shows the line; the user must send it in their own chat message. Any change invalidates the digest, so old lines stop working.

## Limitations (read before relying on it)

- **Cooperative gate, not a security sandbox.** Guarding is done in this Host process for children spawned by this plugin. Other agents, the main agent's own `bash`/`read`/`write` tools, other plugins, or a user editing files are not confined by it. Workers write through `atlas_worker_write` with scope and symlink checks; direct Node `fs` access in the Host process is used.
- **Subagent spawning is native DSH API** (`ctx.subagents.startActivation` + `swarm`-style provider), but automatic child runs have not been exercised live in a new session inside the authoring environment. The state machine, tool operations, guard decisions, human-token checks and worker read/write path are covered by local tests with a fake Host.
- The composer bar is plain React via the DSH Client module loader; it was not visually verified in a running page from the authoring session.
- `request_change` reopens affected lanes and requires re-plan + re-review + a fresh human plan approval; unaffected lanes keep their reviewed plans unless their scope intersects the change.
- No marketplace publishing, no external network calls, no telemetry.

## Tests

```powershell
cd workflow-atlas
node src\smoke.test.js
node test\host.test.js
```

## Files

- `index.js` — Host plugin (tools, guard, subagent orchestration, `/atlas`, status route, lifecycle).
- `src/atlas.js` — pure state machine; no DSH dependency.
- `client.js` — composer dock status bar (module id `dsh-workflow-atlas`).
- `cordis.patch.yml`, `package.json`, `locale/`, `icon.svg` — bundle manifest and display resources.
- `test/host.test.js`, `src/smoke.test.js` — local tests.
