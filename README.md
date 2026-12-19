# Workflow Atlas

<p align="center">
  <a href="https://github.com/HuangWeiLong-dot/dsh-workflow-atlas/releases"><img src="https://img.shields.io/github/v/release/HuangWeiLong-dot/dsh-workflow-atlas?display_name=tag&sort=semver&style=flat-square" alt="GitHub release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/HuangWeiLong-dot/dsh-workflow-atlas?style=flat-square" alt="GitHub license"></a>
  <a href="https://github.com/HuangWeiLong-dot/dsh-workflow-atlas/stargazers"><img src="https://img.shields.io/github/stars/HuangWeiLong-dot/dsh-workflow-atlas?style=flat-square" alt="GitHub stars"></a>
  <a href="https://github.com/HuangWeiLong-dot/dsh-workflow-atlas/commits/main"><img src="https://img.shields.io/github/last-commit/HuangWeiLong-dot/dsh-workflow-atlas?style=flat-square" alt="GitHub last commit"></a>
  <a href="https://github.com/HuangWeiLong-dot/dsh-workflow-atlas/issues"><img src="https://img.shields.io/github/issues/HuangWeiLong-dot/dsh-workflow-atlas?style=flat-square" alt="GitHub issues"></a>
</p>

A self-contained DeepSeek Harness (DSH) Host + Client plugin for running a **Main leader (+ optional Company preset) → Staffing → Plan → Review → Human approval → Bounded execution → Acceptance → Retrospective** workflow.

Workflow Atlas owns its employee roster, company templates, run state, staffing UI and DSH skill bindings. It does not read or require any other plugin.

## Interface previews

Static previews rendered from the current client palette, copy and control hierarchy (`docs/showcase.html`). Sample run data is illustrative, not a live conversation or an audit record.

### Conversation Dock · persistent Main Leader

Choose the main leader for the conversation and optionally attach a Company team preset. The Dock stays mounted while idle and never creates child agents just by selecting a leader.

<img src="docs/screenshots/01-dock-idle.png" alt="Workflow Atlas Dock idle: choose a persistent main leader and an optional company preset" width="100%">

### Staffing gate · Planner, Worker, independent Reviewer

After `classify`, the Dock expands a **Confirm the team** panel. Every lane gets three separately configurable seats and skill lists; no child is spawned until the user confirms the team.

<img src="docs/screenshots/02-staffing.png" alt="Workflow Atlas staffing gate with separate Planner, Worker and independent Reviewer selectors" width="100%">

### Human plan gate · explicit approval, Cancel plan and Archive run

Planner and independent Reviewer results appear in the live stage rail. The human can only insert or copy the readable approval sentence and send it in their own message; Atlas never approves for them. **Cancel plan** returns the lane to `changes-requested`. **Archive run** removes an obsolete run from the Dock while keeping it in audit history.

<img src="docs/screenshots/03-plan-approval.png" alt="Workflow Atlas plan approval gate with approval sentence, Cancel plan and Archive run controls" width="100%">

### Native DSH settings · organization, seats and budgets

The plugin's own Settings page lists Companies and Employees, exposes installed Skill and local model discovery in the editors, and supports JSON export/import. Built-in companies remain read-only templates.

<img src="docs/screenshots/04-organization.png" alt="Workflow Atlas native settings page showing built-in company templates, leaders, members, seats and budgets" width="100%">

### Run audit history

The Runs tab keeps archived and active runs in one audit trail, including main leader, confirmed staffing, actual child agents, requirements and decisions. Confirmed staffing that differs from the actual spawned seats is flagged.

<img src="docs/screenshots/05-run-history.png" alt="Workflow Atlas run audit history with active, archived and delivered runs" width="100%">

### One `/atlas` command · native popup menu

One top-level slash command opens a searchable, localized menu containing Atlas subcommands and every employee as a main-leader choice. It does not add multiple top-level Atlas commands.

<img src="docs/screenshots/06-slash-menu.png" alt="Workflow Atlas slash command popup menu with subcommands and main-leader choices" width="100%">

## What is implemented

### 1. Atlas-owned organization

Employees and companies live in the plugin's own `<dataDir>/organization.json` (`dataDir` defaults to `$DSH_HOME/workflow-atlas`). Built-in entries are generic templates that require no third-party skill pack.

- **Built-in employees** (`src/roles.js`): `tech-lead`, `planner`, `frontend-developer`, `backend-architect`, `software-engineer`, `code-reviewer`, `ui-designer`, `test-automation-engineer`, `devops-automator`.
- **Built-in companies** (`src/organization.js`): `general-delivery` (full general team, budget 16 agents / 6 workers) and `lean-pair` (small delivery pair, budget 8 agents / 2 workers).
- **Custom employees**: `id`, `name`, `description`, `instructions`, recommended `skills`, and optional default `route: {provider, model, effort?}`.
- **Custom companies**: `id`, `name`, `description`, `leader`, member `employees`, default `seats` (`planner`, `lead`, `reviewer`, `frontend`, `backend`, `module`), and optional `budget: {maxAgents?, maxWorkers?}` (integers 1–100).
- Built-ins are read-only templates; custom records are editable/deletable. Employees referenced by a company cannot be deleted until removed from that company.

Manage them through the `workflow_atlas` tool ops:

```json
// op: save_employee
{ "employee": { "id": "acme-builder", "name": "Acme Builder", "description": "House builder", "instructions": "Build with Acme patterns.", "skills": ["acme-guide"] } }

// op: save_company
{ "company": { "id": "acme-team", "name": "Acme Team", "leader": "acme-lead", "employees": ["acme-lead", "acme-builder", "acme-reviewer"], "seats": { "planner": "acme-builder", "lead": "acme-builder", "reviewer": "acme-reviewer", "frontend": "acme-builder", "backend": "acme-builder", "module": "acme-builder" } } }
```

Other ops: `delete_employee` (`employeeId`), `delete_company` (`companyId`). The same operations power the built-in management page through `POST /workflow-atlas/employee`, `/workflow-atlas/company`, `/employee/delete`, `/company/delete`.

### Management page

Open **Settings → Workflow Atlas 团队 / Workflow Atlas teams**. The plugin registers its own `settings.section` entry (`workflow-atlas-settings`), so this is a real first-class DSH settings page, not a separate web app. It also registers a matching `settings.section.icon` using Atlas's four-lane brand glyph, so the Settings navigation item has its own icon instead of DSH's default settings glyph; the shell owns the button, label and active-state wrapper.

- **Companies tab**: lists built-in and custom companies with description, default team leader, members, default seats and run cost limits. Built-ins can be duplicated into custom entries but not edited/deleted. Custom companies can be created, edited and deleted; the editor manages name, description, member checkboxes, default team leader, the six default seat mappings and optional `maxAgents` / `maxWorkers`. The company's `leader` field is only a team-default/fallback for seats; the conversation Main Leader is selected independently.
- **Employees tab**: lists every employee with id, description, recommended skill tags and optional default model route. Built-ins are read-only; custom employees can be created, edited and deleted. The editor manages id/name/description/instructions, recommended skills chosen from the installed DSH skill catalog, and optional provider/model/reasoning-effort.
- **Runs tab**: read-only audit history from `GET /workflow-atlas/history?limit=…`, newest first. Each expandable run shows optional company preset, main leader, revision, effective agent/worker limits, the **user-confirmed staffing** (Planner, Worker and independent Reviewer with skills per lane), **actual spawned children** (kind, lane, employee, skills, model route, preset, start/finish/stop/progress report), human decision records with message sequence numbers, and flagged `staffingIssues` whenever an actual child differs from the confirmed seat or was spawned without a confirmed assignment.
- **Export / Import JSON**: `GET /workflow-atlas/organization/export` returns `{format:"workflow-atlas-organization",version:1,exportedAt,employees:[…],companies:[…]}` containing only custom entries. The import panel accepts pasted JSON, validates every employee and company before committing, and offers `merge` (any custom ID conflict rejects the whole import) or `replace` (replaces all custom entries; built-in templates remain available). Failures never partially update memory/disk. Every `saveAtomic` write keeps the previous `organization.json.last` as a one-version local backup; the import panel reports whether it exists. Exported JSON is the portable backup/restore format.
- CRUD calls the plugin's own HTTP bridge and updates only Atlas-owned data. Errors from validation or dependencies (for example deleting an employee still used by a company) are shown inline.

### Model and cost governance

- **Employee default route** is optional. Resolution order for a child is: explicit lane `assign` → plugin config `roles[role]` → assigned employee `route` → plugin global `route` → inherit the main conversation's current model. Both provider and model are required together; partial routes fail validation.
- **Company budgets** are frozen into `run.limits` at `new`: `maxAgents` caps every started child for the run; `maxWorkers` caps concurrent dispatched workers. Omitted fields inherit plugin config defaults (`maxAgents: 16`, `maxWorkers: 6`). Tool/dock `agents` data reports the effective `limit` and `maxWorkers`.
- Every `spawns`/`assignments` entry records the effective model `route` and employee instruction digest so a run can be audited.

### Local user/machine auto-discovery

Employee creation does not ask the user to recall local capabilities. `GET /workflow-atlas/organization` now reads:

- **All installed Skills**: the reader unions every live Agent's `skills.list({scope: agent, cwd})` — which includes the global/user layer and preset-mounted Skill layers such as the bundled Agency Skills — then adds project Skills from offline known workspaces and falls back to the unscoped global read when no Agent is live. Entries are merged by winning name. The API still carries description, source, `modelInvocable`, `userInvocable`, and workspace names for internal/audit use. The editor offers only model-invocable Skill names to children, so user-invoked-only Skills are not offered as child capabilities.
- **Live model catalog** from DSH `modelController.catalog()`: the machine/deployment default `{provider, model, reasoningEffort}`, every provider group and routable model, plus per-model reasoning efforts, defaults and provider failures. The response shape is `modelCatalog: {available, default, groups, failures, error}`.
- **Runtime/user-relevant local context** in `localContext`: platform/architecture, Node version, Skill totals, model/provider counts, the default model, and known workspace ids/titles/paths with newly discovered Skill counts. This is displayed in the employee editor and is not written into the employee.

The new-employee editor shows this auto-read summary, offers provider → model → reasoning-effort dropdowns populated from the catalog, explains the machine default and has a **Use machine default** button. Existing routes whose provider/model is temporarily unavailable remain selected with an “unavailable” option instead of being silently lost. If the catalog cannot be read, the editor reports the reason and falls back to manual provider/model/effort fields. Skill pickers intentionally show **only the Skill name**: no description, source, workspace label or hover detail is rendered there, avoiding text overlap in the narrow check grid. The same name-only treatment applies to the staffing Skill picker.

Skills are not bundled or guessed. Children use the `standard` preset for DSH's real `skill` tool/catalog; selections in the UI are populated from installed DSH skills (`installedSkills`), plus each employee's recommended skills. If a selected skill is missing at runtime the child must report the gap honestly.

### 2. Main leader chosen by the user

The dock stays mounted above the composer even when there is no run. Expand it and choose a **main leader employee** from all Atlas employees. A **Company / team preset is optional**: it supplies the staffing roster, default seats and run budget, but it does not bind the main leader and the leader does not have to be a member of that company.

The user's choice is submitted to `POST /workflow-atlas/leader` with `{sessionId, leaderId, companyId?}`. It is persisted per conversation in `<dataDir>/leader-selections.json`; it is **not consumed by `new`**, remains active across multiple runs and plugin reloads, and is replaced only when the user selects another leader. `POST /workflow-atlas/leader/clear` with `{sessionId}` clears it (the Dock exposes a **Clear leader** button, and `/atlas` has a clear-leader subcommand).

Selecting a leader immediately registers session-scoped role context: a `systemPrompt.context` provider for the root conversation reads the current selection at every model step and injects the employee's name, instructions, recommended Skills, optional company preset, and the rule that staffing must be confirmed by the user. It is not injected into Atlas child agents. Clearing the selection removes that context on the next step.

`workflow_atlas new` requires the current persistent user selection. It returns the run bound to that leader plus `leaderAssignment` (`id`, `name`, `instructions`). A single selected leader can own multiple runs. Atlas never auto-selects a leader for `new`; if none is selected it asks the user to choose one.

### 3. Staffing confirmation gate

After `classify`, the run gets a `staffing` proposal built from the optional company seats or from generic defaults, with each employee's recommended skills. Its status is `pending`; `plan`, `integrate`, `review` and `dispatch` refuse to spawn any child until the user confirms it.

The dock automatically expands an interactive **Confirm the team** panel for a pending staffing proposal. For every lane it shows:

- **Planner** employee selector and independent Skills list;
- **Worker** employee selector and independent Skills list (Planner and Worker may be the same employee);
- **Independent Reviewer** employee selector and Skills list (Reviewer is excluded from both Planner and Worker choices).

With a Company preset, candidates are that company's roster. With no Company preset, all Atlas employees are available. Defaults for a preset come from `seats`; without a preset Atlas picks generic built-ins (for example `planner` → `frontend-developer`/`backend-architect`/`software-engineer`, with `code-reviewer` as reviewer).

On confirm, the user's choices are persisted as `run.staffing.assignments`: `{ plannerEmployeeId, plannerSkills, workerEmployeeId, workerSkills, reviewerEmployeeId, reviewerSkills }` for each lane, with `confirmedBy: "user"` and a new revision. The handler rejects stale/missing employees and rejects using the same employee as Reviewer and Planner or Worker of one lane. Confirmation is available only before any child has started. Old persisted runs with the former `{employeeId, skills, reviewer...}` shape are normalized on read (the old implementer maps to both Planner and Worker).

After that confirmation the Host automatically wakes the live root Agent with `agent.followup(...)` using a Workflow Atlas UI-event message. The message is sourced as `workflow-atlas` (not `user`), so it never counts as a human approval. It tells the main leader to continue immediately — plan every unplanned lane, review each plan with the confirmed independent Reviewer, replan against any `changes` findings, then stop at the next human plan-approval gate. No extra “I confirmed” chat message is needed from the user.

At the human plan gate the Dock now also shows **Cancel plan**. `POST /workflow-atlas/plan/cancel` with `{sessionId, runId, reason?}` rejects the pending plan without pretending it was approved, returns lanes to `changes-requested`/`branch`, saves the reason and wakes the live root Agent as another `workflow-atlas` UI event. The leader acknowledges that the plan was not approved, asks what should change (or uses revision feedback already in the conversation), and does not automatically re-review an unchanged plan.

Each child prompt includes its seat's employee name/instructions and explicitly selected skills (Planner and Worker use their own employee/skills, Reviewer uses its own). The prompt also states that Atlas scope, structured output and tool grants override employee/skill text. `run.spawns` and tool `assignments` record `employee`, `employeeSource` (`builtin`/`custom`), instruction digest and `skills`.

### 4. Strict, bounded, auditable execution

- **Independent planning/review**: `plan`/`integrate`/`review` without a plan/review object spawn Atlas-owned read-only children. Authored pass plans/reviews are rejected by default (`allowAuthored` is degraded opt-in only).
- **Inherited route**: omit `route` to inherit the main conversation's current model; optional `route`/`roles`/lane `assign` override.
- **Budget and duplicate protection**: `maxAgents` (default 16) caps started children for a run; duplicate plan/review for the same version is rejected before spawning.
- **Atomic failures**: validation, route and start failures restore the pre-call run snapshot and do not create phantom revisions. Outputs are sanitized to lossless JSON.
- **Tool guard**: Planner/Reviewer may use `read`, `glob`, `grep`, `read_image`, `skill` and Atlas worker read/report; Workers may use `atlas_worker_read/write/report`, `read_image`, `skill`. Shell, generic edit/write and nested subagent tools remain denied. Worker writes stay within dispatched files with optimistic SHA-256 checks.
- **Dedicated worktree**: `new.workspace` optionally binds the run to an absolute existing directory.

### 5. Readable, replay-safe human approvals

Human gates no longer show hashes or opaque tokens. `humanConfirmation`/`humanConfirmations` return readable Chinese and English sentences, for example:

- `我确认《…》这份需求简报，可以开始规划。` / `I confirm the brief for "…". Start planning.`
- `我批准《…》的第 2 版计划，可以开始执行。` / `I approve plan v2 for "…". Start execution.`
- `我验收通过《…》的这次交付。` / `I accept the delivery for "…".`

The full SHA-256 digest chain remains internal. Only a genuine new `user/message` containing a current sentence counts; the last consumed user-message sequence is persisted so old confirmations cannot replay after edits. The dock can copy or insert the sentence into the composer, never submit it. The human plan/delivery gates still follow the same digest-bound rules.

## Tools and ops

`workflow_atlas`: `inspect`, `new`, `brief`, `preview_brief`, `confirm_brief`, `classify`, `plan`, `integrate`, `review`, `dispatch`, `accept_work`, `return_work`, `deliver`, `approve_plan`, `reject_plan`, `approve_delivery`, `retrospective`, `request_change`, `abort_plan_review`, `archive`, `save_employee`, `save_company`, `delete_employee`, `delete_company`.

`archive` accepts `{run, expectedRevision, reason}`. It marks an obsolete run with `archivedAt`/`archiveReason` and bumps its revision. Archived runs disappear from the Dock/`GET /runs` and `inspect`'s active list, but remain in `/history` and on disk for audit. A run with active child Agents cannot be archived.

Child tools: `atlas_worker_read`, `atlas_worker_write`, `atlas_worker_report`.

### DSH slash commands

Atlas registers **only one** client-owned `commandUi` contribution in the `/` menu: **`/atlas`**, with the Atlas four-lane brand icon. Typing or selecting `/atlas` opens one native searchable `popupSelect` menu whose options are the subcommands. No other top-level Atlas commands are registered.

The `/atlas` menu contains an **Atlas subcommands** group:

- **See runs in this conversation** — stages, revisions and pending staffing warnings.
- **Open Workflow Atlas settings** — same section/fallback overlay as the Dock gear.
- **Organization overview** — company/employee counts, custom employee count and current main leader.
- **Clear the current main leader** — removes the persistent selection and its injected role context.
- **Local model catalog** — local DSH default model and each Provider's model ids.
- **Local Skills catalog** — installed Skill names only (no source/description detail), plus installed/usable counts.
- **Run audit history** — recent run summaries, child budgets and staffing-mismatch warnings.

The same popup also includes a **Choose main leader** group listing every Atlas employee. Selecting one explicitly submits the user's leader choice for this conversation through the same leader endpoint as the Dock (without attaching a company preset). Subcommand results report through the session composer notice channel.

## Flow

1. `inspect`. In the dock, the user picks a **main leader** (optionally attaches a Company preset). The leader context is injected immediately and stays active. Then `new` (optional workspace); the selection is not consumed.
2. `brief` → `preview_brief` → user sends readable confirmation → `confirm_brief`.
3. `classify`. The run pauses with `staffing.status = "pending"`. No child is spawned.
4. User confirms/edits **Planner + Worker + independent Reviewer** and each seat's skills in the dock → `staffing.status = "confirmed"`.
5. `plan` each lane uses that lane's confirmed Planner; `integrate` uses the lead lane's Planner; dispatch uses the confirmed Worker. Children receive their own seat's employee and skills.
6. `review` each lane with its assigned independent Reviewer employee.
7. User sends readable plan approval → `approve_plan` → `dispatch` → inspect report → `accept_work`/`return_work`.
8. `deliver` → user sends readable delivery sentence → `approve_delivery`.
9. `retrospective` closes the run.

Run files are `<dataDir>/runs/<id>.json`; persistent per-conversation leader selections are in `<dataDir>/leader-selections.json`; revisions/events are in `<dataDir>/ledger/`. Every model mutation takes `expectedRevision`. User-driven staffing confirmation increments revision too and invalidates any stale expected revision held by the model.

## Configuration

```yaml
# Defaults shown.
dataDir: ''        # empty → $DSH_HOME/workflow-atlas; organization.json also lives here
provider: ''       # optional subagent provider (otherwise spawn/local/in-process auto-detect)
route: null        # optional {provider, model, effort}; omit to inherit the current conversation model
roles: {}          # optional per-role model overrides: planner, lead, review, worker
timeoutMs: 300000
maxWorkers: 6      # concurrent worker cap
maxAgents: 16      # every started Atlas child counts for the whole run
allowAuthored: false  # degraded mode only; not independent planning/review
childPreset: standard # provides DSH skill tool/catalog
```

The plugin's `organization.json` is created only when a custom employee/company is saved.

## Composer dock

Native DSH menu styling (surface, radius, elevation, 13px type) with neutral labels and subtle status colors. Sections:

- **Idle**: main-leader selector over all employees, optional Company preset selector (`No company — all employees`), selected employee description and recommended skills, explicit confirm button, a **Clear leader** button for an existing persistent selection, and a short hint explaining that the company preset does not bind the leader.
- **Planning staffing pending**: auto-open “Confirm the team” form with separate Planner, Worker and independent Reviewer selectors plus their own skill checklists for every lane; confirm button.
- **Executing / approvals / done**: compact run summary, lanes, child budget, readable approval sentence with Copy/Insert.
- **Dock actions (both idle and active)**: a gear button opens the Atlas settings section, using the live DSH settings shell section opener when available and a native-styled frame-wide fallback dialog otherwise; a refresh button uses a clean circular-arrow icon, spins and is disabled for at least 650 ms on a manual refresh so even a fast response has visible feedback.
- **Header alignment**: the idle/summary text (for example “Standing by · no active run”) is right-aligned against the disclosure chevron, leaving the title on the left instead of crowding it. The selected-leader confirmation “Ready. Keep going in the conversation with this leader.” is also right-aligned on its action row.
- **Conversation column alignment**: the Dock root uses the same geometry as DSH's Goal/Queue dock cards — `width = 100% − 2×composer-side-clearance − 4×composer-dock-inset` and `max-width = composer-card-max-width − 4×composer-dock-inset`. This aligns its left/right edges with Ongoing Goal and the message column, instead of matching the wider composer window.
- **Live workflow rail**: the same compact, borderless rail is shown for idle and active runs. Idle keeps all steps neutral; an active run maps its real `stage` to Align / Plan / Approve / Execute / Deliver / Retrospective, marking completed steps with checks, the current step with the cool focus ring, and future steps as pending. During planning/review and execution it reads the run's actual child assignments and shows the live agents under **Live agents** (kind, lane, employee, working/done/stopped); when none are currently running it shows the relevant **Recent agents** instead. It has no top separator line and sits in a softly tinted rounded surface above the footer.
- **Dock dropdowns**: Company, main leader and other Atlas selects use a unified 32px control surface, DSH border/radius/type tokens, hover/disabled states and a custom chevron rather than the browser's default select appearance. Opening one uses Atlas's own option menu in the frame-wide overlay — not the OS-native `<select>` popup — with the DSH menu surface, elevation, rounded option rows, hover rows, selected checkmark, ellipsis/wrapping labels, viewport-aware positioning, scrolling and Escape/outside-click dismissal.

Only the live running summary uses DSH's animation tokens with a masked glyph shimmer. The refresh spin and shimmer both respect reduced motion.

## Tests

```powershell
npm test
```

State-machine smoke tests, Host adapter tests (auto harness covers legacy flow, persistent/clearable user-selected leader, independent leader without a company preset, manual staffing pending/confirm/blocking, custom employees/companies and skills, local model/Skill auto-discovery, employee route and company budget enforcement, HTTP CRUD, audit history, atomic export/import conflicts, strict route and self-review rejection, rollback, worker guard) and Client tests (manifest, native styling, shimmers, dock settings/refresh controls, single /atlas command menu and icons, leader selector and clear action, Planner/Worker/Reviewer staffing editor, composer handoff, idle persistence, full settings management editors with local-catalog selectors, audit-history rendering and import panel flow).

## Known limits / next slice

- Automated tests cover the complete adapter state transitions with fake subagents; a live end-to-end human-gated run with real `standard` preset children and real DSH skills has not yet been executed.
- The management page and Dock are tested through component-render tests and the HTTP bridge through handler integration tests; a fully live end-to-end run with real human clicks and real `standard` preset children is still pending.
- Built-in employees are generic expertise profiles, not persistent humans. Each child is a fresh agent instance; skills relying on unavailable shell/edit tools must report limitations.
- The gate is cooperative host logic, not an OS sandbox. A full review of route authentication/CSRF for the local HTTP write bridge is still advisable before exposing it beyond loopback.
