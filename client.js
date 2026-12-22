window.__ModuleLoader__.load({
  id: 'dsh-workflow-atlas',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;

    const LIVE_STAGES = new Set(['branch', 'lead_review', 'execute', 'retrospective']);

    const COPY = {
      en: {
        brand: 'Workflow Atlas',
        stages: { align: 'Aligning brief', branch: 'Planning', changesRequested: 'Plan needs revision', lead_review: 'Reviewing plans', human_plan: 'Plan needs approval', execute: 'Executing', deliver: 'Delivery needs acceptance', retrospective: 'Retrospective', done: 'Complete' },
        actions: {
          align: 'Shape a concrete brief, then preview it for the human.',
          branch: 'Planners draft lane plans; the lead integrates shared contracts.',
          lead_review: 'Review the current plans before they go to the human.',
          human_plan: 'Review the plan. If it looks right, send the approval sentence in your own message.',
          execute: 'Only approved scope may run. Inspect reports and accept or return the work.',
          executeReady: 'Every lane is accepted. Freeze the delivery evidence for human acceptance.',
          deliver: 'Review the delivery evidence and confirm accept or return in your own message.',
          retrospective: 'Record concrete lessons, rules and follow-up actions.',
          done: 'Run complete. New scope requires a fresh change request and approval.',
          replan: 'A change request is waiting: replan and re-review only the affected lanes.',
        },
        laneStatus: { pending: 'pending', planned: 'planned', 'changes-requested': 'needs revision', dispatched: 'working', accepted: 'accepted', returned: 'returned', stale: 'stale' },
        next: 'Next step', approval: 'Your decision', cancelPlan: 'Cancel plan', cancellingPlan: 'Cancelling…', planCancelFailed: 'Could not cancel the plan.', revisionWaiting: 'Some lanes need revision before this plan can be approved. Continue with the main leader to address the feedback, or archive the run.', archiveRun: 'Archive run', archivingRun: 'Archiving…', archiveConfirm: 'Archive this run? It will leave the Dock but remain in run history.', archiveFailed: 'Could not archive this run.',
        approvalHint: 'Read the sentence below. If it is right, send it in your own message. Atlas will never approve for you.',
        insert: 'Insert into composer', inserted: 'Inserted', copy: 'Copy sentence', copied: 'Copied', copyFailed: 'Clipboard unavailable — select the sentence and copy it.',
        lanes: 'Work lanes', lanesCount: '{n} lanes', agents: 'Child agents', agentUsage: 'Spawned {used}/{limit} · {running} running', agentUsageTitle: 'Spawned counts every started Atlas child attempt, including attempts rolled back from run state. Running counts only children active now.', refresh: 'Refresh', settings: 'Open Workflow Atlas settings', syncing: 'Syncing', updated: 'Updated', offline: 'Status offline — showing the last known state',
        show: 'Show run details', hide: 'Hide run details', planVersion: 'plan v{v}', reviewSpawned: 'reviewed', reviewAuthored: 'self-reviewed', noLanes: 'No lanes classified yet',
        idleStage: 'Standing by', idleSummary: 'Standing by · no active run in this conversation',
        idleAction: 'Choose a main leader for this conversation. A company preset is optional. No child agents are created at this step.',
        idlePath: 'Align → Plan → Approve → Execute → Deliver → Retrospective', idleZero: 'Idle · 0 child agents', running: 'live', workflowRail: 'Workflow progress', liveAgents: 'Live agents', recentAgents: 'Recent agents', agentWorking: 'working', agentDone: 'done', agentStopped: 'stopped',
        errorRetry: 'Use Refresh to retry.', roleLead: 'lead', roleFrontend: 'frontend', roleBackend: 'backend', roleModule: 'module',
        chooseCompany: 'Company preset · optional', chooseNoCompany: 'No company — all employees', companyOptionalHint: 'A company is an optional team preset for default planners, workers, reviewers and budget. It does not bind the main leader.', chooseLeader: 'Main leader', confirmLeader: 'Set main leader', saving: 'Saving…', leaderSet: 'Leader selected', leaderSaved: 'Ready. Keep going in the conversation with this leader.', leaderCleared: 'Leader selection cleared.', clearLeader: 'Clear leader', clearing: 'Clearing…', loadingTeam: 'Loading employees and team presets…',
        staffingTitle: 'Confirm the team', staffingHint: 'Review every seat before any child is created. Choose a Planner, a Worker and an independent Reviewer for each lane. Planner and Worker may be the same employee; the Reviewer must be different from both.',
        staffingFor: '{lane} · {role}', planner: 'Planner', worker: 'Worker', reviewer: 'Independent reviewer', skills: 'Skills', confirmTeam: 'Confirm team & continue', confirmingTeam: 'Confirming…', staffingSaved: 'Team confirmed by you.', recommended: 'recommended', recommendedMissing: 'not available on this machine', noSkills: 'No extra skills', leaderLabel: 'Main leader', noLeader: 'No leader', teamEmpty: 'The lead has not classified lanes yet.',
      },
      zh: {
        brand: 'Workflow Atlas',
        stages: { align: '对齐 Brief', branch: '规划中', changesRequested: '计划待修订', lead_review: '评审计划中', human_plan: '待你批准计划', execute: '执行中', deliver: '待你验收交付', retrospective: '复盘中', done: '已完成' },
        actions: {
          align: '把需求写成可验收的 Brief，再预览给人类确认。',
          branch: 'Planner 拆解各自 lane；Lead 集成共享契约与依赖。',
          lead_review: '评审当前计划，通过后再交给人类批准。',
          human_plan: '审阅计划；认可后，在对话中亲自发送那句批准。',
          execute: '只允许已批准范围执行。检查回报后验收或退回。',
          executeReady: '所有 lane 已验收，整理交付证据等待人类验收。',
          deliver: '审阅交付证据，并在对话中亲自确认接受或退回。',
          retrospective: '沉淀具体教训、规则和后续行动。',
          done: '运行已完成。新范围需要重新发起变更并审批。',
          replan: '有变更待处理：只重规划、重评审受影响的 lane。',
        },
        laneStatus: { pending: '待规划', planned: '已规划', 'changes-requested': '需修改', dispatched: '执行中', accepted: '已验收', returned: '已退回', stale: '已过期' },
        next: '下一步', approval: '需要你的决定', cancelPlan: '取消计划', cancellingPlan: '取消中…', planCancelFailed: '取消计划失败。', revisionWaiting: '部分 lane 需要修订后才能批准计划。请继续由主负责人处理反馈，或归档这个运行。', archiveRun: '归档运行', archivingRun: '归档中…', archiveConfirm: '归档这个运行吗？它会从 Dock 移除，但运行历史仍会保留。', archiveFailed: '归档运行失败。',
        approvalHint: '确认无误后，把下面这句话发到你自己的消息里。Atlas 不会替你批准。',
        insert: '填入输入框', inserted: '已填入', copy: '复制这句话', copied: '已复制', copyFailed: '剪贴板不可用，请选中这句话手动复制。',
        lanes: '工作分工', lanesCount: '{n} 条', agents: '子代理', agentUsage: '已派生 {used}/{limit} · 当前运行 {running}', agentUsageTitle: '已派生统计所有已启动的 Atlas 子代理尝试（含已从运行状态回滚的失败尝试）；当前运行只统计此刻仍在执行的子代理。', refresh: '刷新', settings: '打开 Workflow Atlas 设置', syncing: '同步中', updated: '已同步', offline: '状态暂时不可用 · 显示上次同步结果',
        show: '展开运行详情', hide: '收起运行详情', planVersion: '计划 v{v}', reviewSpawned: '已独立评审', reviewAuthored: '自审', noLanes: '尚未划分工作流 lane',
        idleStage: '待命中', idleSummary: '待命中 · 当前对话暂无运行中的工作流',
        idleAction: '为当前对话选择主负责人。Company 团队预设是可选的。此时不会创建任何子代理。',
        idlePath: '对齐 → 规划 → 批准 → 执行 → 交付 → 复盘', idleZero: '空闲 · 0 个子代理', running: '运行中', workflowRail: '工作流进度', liveAgents: '当前子代理', recentAgents: '最近子代理', agentWorking: '执行中', agentDone: '已完成', agentStopped: '已停止',
        errorRetry: '点刷新图标重试。', roleLead: 'lead', roleFrontend: 'frontend', roleBackend: 'backend', roleModule: 'module',
        chooseCompany: '公司团队预设 · 可选', chooseNoCompany: '不选公司 — 从全部员工中选择', companyOptionalHint: '公司只是可选的团队预设，用于默认 Planner、Worker、Reviewer 与预算；它不会绑定主负责人。', chooseLeader: '主负责人', confirmLeader: '选定主负责人', saving: '保存中…', leaderSet: '已选定负责人', leaderSaved: '已选定。继续在对话中向这位负责人交办任务。', leaderCleared: '主负责人选择已清除。', clearLeader: '清除负责人', clearing: '清除中…', loadingTeam: '正在读取员工与团队预设…',
        staffingTitle: '确认组队', staffingHint: '派发前先确认每个席位。每个 lane 分别选择 Planner、Worker 和独立的 Reviewer；Planner 与 Worker 可以是同一员工，但 Reviewer 必须与二者都不同。',
        staffingFor: '{lane} · {role}', planner: '规划 Planner', worker: '执行 Worker', reviewer: '独立评审', skills: 'Skills', confirmTeam: '确认组队并继续', confirmingTeam: '确认中…', staffingSaved: '已由用户确认组队。', recommended: '推荐', recommendedMissing: '本机不可用', noSkills: '未选择额外 Skills', leaderLabel: '主负责人', noLeader: '未选择负责人', teamEmpty: '主负责人还没有划分工作 lane。',
      },
    };

    const SETTINGS_COPY = {
      en: {
        title: 'Workflow Atlas teams', desc: 'Define the employees and companies your workflow can use. Skills come from the DSH skills installed on this machine. Built-in role text is read-only, but every position can change its default model; duplicate a template to customize the rest.',
        companies: 'Companies', employees: 'Employees', newCompany: 'New company', newEmployee: 'New employee', loading: 'Loading organization…', refresh: 'Refresh', retry: 'Retry',
        builtin: 'Built-in', custom: 'Custom', edit: 'Edit', duplicate: 'Duplicate', delete: 'Delete', confirmCompany: 'Delete company "{name}"?', confirmEmployee: 'Delete employee "{name}"?',
        saved: 'Saved.', readOnly: 'Built-in template · role text read-only', changeModel: 'Change model', modelOnlyTitle: 'Change default model', modelOnlyHint: 'Changes the service model for future child agents. Planner/Reviewer threads already created in a run keep the model they started with.', allModelsLabel: 'All available models', noCompanies: 'No companies yet.', noEmployees: 'No employees yet.', noSkillsFound: 'No installed skills discovered yet. Refresh or install skills through DSH first.',
        employeeId: 'Employee ID', name: 'Name', description: 'Description', instructions: 'Role instructions', skills: 'Recommended skills', advisoryLabel: 'Suggested skills · advisory only', recommended: 'recommended', recommendedMissing: 'not available on this machine', save: 'Save', saving: 'Saving…', cancel: 'Cancel', idHint: 'lowercase letters, digits, hyphens; cannot be changed later',
        companyId: 'Company ID', leader: 'Main leader', teamLeaderDefault: 'Default team leader', members: 'Members', seats: 'Default seats', selectLeader: 'Select a main leader', selectMember: 'Select at least one employee',
        seatPlanner: 'Planner', seatLead: 'Lead', seatReviewer: 'Reviewer', seatFrontend: 'Frontend', seatBackend: 'Backend', seatModule: 'Module', defaultSeat: 'Default (inherit)', none: 'Not set',
        routeTitle: 'Default model route · optional', routeLabel: 'Route', routeHint: 'Leave empty to inherit the conversation model. Both provider and model must be filled together. Explicit lane.assign and plugin roles overrides win.', routeProvider: 'Provider', routeModel: 'Model', routeEffort: 'Reasoning effort',
        localAuto: 'Auto-read from this machine: {skills} installed Skills ({usableSkills} available to child agents), {models} models across {providers} Providers. Machine default: {defaultModel}.',
        localSkillsError: 'Local Skill discovery reported an error: {error}', localModelsError: 'Local model catalog unavailable: {error}', modelCatalogEmpty: 'No routable local model catalog is currently available. You can still type a provider and model manually.',
        inheritModel: 'Inherit conversation model (no fixed route)', selectProvider: 'Select Provider', selectModel: 'Select Model', selectEffort: 'Model default reasoning effort', unavailableRoute: 'currently unavailable on this machine', modelDefaultLabel: 'machine default',
        useDefaultModel: 'Use machine default', localRuntime: 'Local runtime: {platform}/{architecture} · Node {nodeVersion} · {workspaces} known workspaces.',
        budgetTitle: 'Run cost limits · optional', budgetHint: 'Blank inherits plugin defaults. These limits apply to each run started with this company.', maxAgents: 'Max child agents', maxWorkers: 'Max concurrent workers',
        newEmployeeTitle: 'New employee', editEmployeeTitle: 'Edit employee', newCompanyTitle: 'New company', editCompanyTitle: 'Edit company',
        history: 'Runs', historyHint: 'Confirmed staffing is what the user approved; actual children are what Atlas spawned. Mismatches are flagged.', noRuns: 'No runs recorded yet.', confirmedStaffing: 'Confirmed staffing', actualChildren: 'Actual children', noConfirmedStaffing: 'No confirmed staffing recorded.', noActualChildren: 'No child agents have been spawned.', approvals: 'Decision log', noApprovals: 'No recorded decisions yet.', auditIssue: 'Audit issue', employeeLabel: 'Employee', plannerLabel: 'Planner', workerLabel: 'Worker', reviewerLabel: 'Reviewer', noCompanyLabel: 'No company preset', inheritedModel: 'inherited model', runAgents: 'agents', maxWorkersLabel: 'max workers', reportDelivered: 'report delivered', running: 'running',
        export: 'Export JSON', imported: 'Import JSON', importTitle: 'Import organization JSON', importHint: 'Paste an exported Workflow Atlas organization JSON. Built-ins stay read-only. Every incoming employee and company is validated before anything is written.', importMode: 'Import mode', merge: 'Merge — reject ID conflicts', replace: 'Replace all custom entries', importConfirm: 'Validate & import', importing: 'Importing…', importDone: 'Imported: {employees} custom employees, {companies} companies.', exported: 'Export downloaded.', importInvalid: 'Paste valid JSON first.', close: 'Close', noSkillsPicked: 'no extra skills', backupAvailable: 'Previous version backup available (organization.json.last).', noBackup: 'No previous version backup yet.',
      },
      zh: {
        title: 'Workflow Atlas 团队', desc: '定义工作流可用的员工与公司。Skills 来自本机实际安装的 DSH Skill 目录。内置模板的职责内容只读，但每个职位都可以更换默认模型；其余内容仍可复制后自定义。',
        companies: '公司 / 团队', employees: '员工', newCompany: '新建公司', newEmployee: '新建员工', loading: '正在读取组织数据…', refresh: '刷新', retry: '重试',
        builtin: '内置', custom: '自定义', edit: '编辑', duplicate: '复制', delete: '删除', confirmCompany: '确认删除公司「{name}」吗？', confirmEmployee: '确认删除员工「{name}」吗？',
        saved: '已保存。', readOnly: '内置模板 · 职责内容只读', changeModel: '换模型', modelOnlyTitle: '更换默认模型', modelOnlyHint: '只修改该职位今后派生子代理时使用的模型。本次运行中已经创建的 Planner/Reviewer 线程仍保留启动时的模型。', allModelsLabel: '所有可用模型', noCompanies: '还没有公司。', noEmployees: '还没有员工。', noSkillsFound: '还没有发现已安装的 Skills。请先刷新或通过 DSH 安装 Skill。',
        employeeId: '员工 ID', name: '名字', description: '简介', instructions: '岗位职责与工作准则', skills: '推荐 Skills', advisoryLabel: '建议 Skills · 仅供参考', recommended: '推荐', recommendedMissing: '本机不可用', save: '保存', saving: '保存中…', cancel: '取消', idHint: '小写字母、数字、连字符；保存后不可修改 ID',
        companyId: '公司 ID', leader: '主负责人', teamLeaderDefault: '团队默认负责人', members: '成员', seats: '默认席位映射', selectLeader: '请选择主负责人', selectMember: '请至少选择一名员工',
        seatPlanner: '规划', seatLead: '整合规划', seatReviewer: '独立评审', seatFrontend: '前端', seatBackend: '后端', seatModule: '通用模块', defaultSeat: '默认（继承）', none: '未指定',
        routeTitle: '默认模型路由 · 可选', routeLabel: '模型路由', routeHint: '留空则继承当前对话模型。Provider 与 Model 必须同时填写或同时留空；显式 lane.assign 与插件 roles 覆盖优先。', routeProvider: 'Provider', routeModel: 'Model', routeEffort: '推理强度',
        localAuto: '已自动读取本机：{skills} 个已安装 Skills（{usableSkills} 个可供子代理加载），{providers} 个 Provider 下的 {models} 个模型。本机默认模型：{defaultModel}。',
        localSkillsError: '读取本机 Skills 时出错：{error}', localModelsError: '读取本机模型目录失败：{error}', modelCatalogEmpty: '当前没有可路由的本机模型目录；仍可手动填写 Provider 与 Model。',
        inheritModel: '继承当前对话模型（不固定路由）', selectProvider: '选择 Provider', selectModel: '选择 Model', selectEffort: '模型默认推理强度', unavailableRoute: '本机当前不可用', modelDefaultLabel: '本机默认',
        useDefaultModel: '使用本机默认模型', localRuntime: '本机运行环境：{platform}/{architecture} · Node {nodeVersion} · 已知 {workspaces} 个工作区。',
        budgetTitle: '单次运行成本限制 · 可选', budgetHint: '留空继承插件默认值。这些限制应用到用该公司的每一次运行。', maxAgents: '子代理上限', maxWorkers: '并发 Worker 上限',
        newEmployeeTitle: '新建员工', editEmployeeTitle: '编辑员工', newCompanyTitle: '新建公司', editCompanyTitle: '编辑公司',
        history: '运行记录', historyHint: '“用户确认组队”是已批准的配置，“实际子代理”是 Atlas 真正派生出的事实；不一致会被标记。', noRuns: '还没有运行记录。', confirmedStaffing: '用户确认的组队', actualChildren: '实际派生的子代理', noConfirmedStaffing: '没有已确认的组队记录。', noActualChildren: '尚未派发任何子代理。', approvals: '人工决定记录', noApprovals: '还没有记录到人工决定。', auditIssue: '审计差异', employeeLabel: '员工', plannerLabel: '规划 Planner', workerLabel: '执行 Worker', reviewerLabel: '评审员', noCompanyLabel: '无公司预设', inheritedModel: '继承对话模型', runAgents: '子代理', maxWorkersLabel: '并发上限', reportDelivered: '已提交报告', running: '运行中',
        export: '导出 JSON', imported: '导入 JSON', importTitle: '导入组织 JSON', importHint: '粘贴从 Workflow Atlas 导出的组织 JSON。内置模板保持只读；所有员工与公司都通过校验后才会一次性写入。', importMode: '导入模式', merge: '合并 — 遇到 ID 冲突则拒绝', replace: '替换全部自定义条目', importConfirm: '校验并导入', importing: '导入中…', importDone: '已导入：自定义员工 {employees}，公司 {companies}。', exported: '已生成导出文件。', importInvalid: '请先粘贴有效的 JSON。', close: '关闭', noSkillsPicked: '未选择额外 Skills', backupAvailable: '已保留上一版本备份（organization.json.last）。', noBackup: '还没有上一版本备份。',
      },
    };

    const STYLE = `
.atlas-root{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;width:calc(100% - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));max-width:calc(var(--dsh-composer-card-max-width,912px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));margin:0 auto;font-family:inherit}
.atlas-root *,.atlas-root *::before,.atlas-root *::after{box-sizing:border-box}
.atlas-card{
  --atlas-cool:color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 28%,var(--dsw-alias-label-secondary,#9ba4b4));
  --atlas-warm:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a441) 38%,var(--dsw-alias-label-secondary,#9ba4b4));
  --atlas-good:color-mix(in srgb,var(--dsw-alias-state-success-primary,#43bd78) 34%,var(--dsw-alias-label-secondary,#9ba4b4));
  position:relative;isolation:isolate;overflow:hidden;margin:0;color:var(--dsw-alias-label-primary);font-family:inherit;
  background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-1,#1c1e24));
  -webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,none);backdrop-filter:var(--dsw-menu-backdrop-filter,none);
  border-radius:var(--dsw-radius-lg,16px);box-shadow:var(--dsw-elevation-panel,0 4px 18px rgba(0,0,0,.24));
}
.atlas-body{display:flex;flex-direction:column;gap:8px;padding:6px 12px}
.atlas-head{display:flex;align-items:center;gap:10px;width:100%;min-height:24px;padding:0;border:none;background:transparent;color:inherit;font-family:inherit;text-align:left;cursor:pointer}
.atlas-head:focus-visible,.atlas-btn:focus-visible,.atlas-icon-btn:focus-visible,.atlas-directive:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--atlas-cool));outline-offset:2px}
.atlas-glyph{display:grid;place-items:center;flex:none;width:16px;height:16px;color:var(--dsw-alias-label-tertiary)}
.atlas-card[data-tone="attention"] .atlas-glyph{color:var(--atlas-warm)}
.atlas-card[data-tone="success"] .atlas-glyph{color:var(--atlas-good)}
.atlas-title{flex:none;font-size:13px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary);white-space:nowrap}
.atlas-summary-text{flex:1 1 auto;min-width:0;overflow:hidden;padding-left:8px;font-size:13px;line-height:24px;font-weight:400;color:var(--dsw-alias-label-tertiary);text-align:right;text-overflow:ellipsis;white-space:nowrap}
.atlas-card[data-tone="attention"] .atlas-summary-text{color:var(--dsw-alias-label-secondary)}
.atlas-chevron{display:grid;place-items:center;flex:none;width:14px;height:14px;color:var(--dsw-alias-label-tertiary)}
.atlas-content{display:flex;flex-direction:column;gap:9px;min-width:0}
.atlas-next{display:flex;align-items:flex-start;gap:10px;min-width:0}
.atlas-next-icon{display:grid;place-items:center;flex:none;width:16px;height:20px;color:var(--dsw-alias-label-tertiary)}
.atlas-next-copy{display:flex;flex-direction:column;min-width:0}
.atlas-next-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-next-text{font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.atlas-section{display:flex;flex-direction:column;gap:8px;min-width:0}
.atlas-section-head{display:flex;align-items:center;gap:10px;min-width:0}
.atlas-section-title{flex:none;font-size:13px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary)}
.atlas-section-meta{flex:1 1 auto;min-width:0;overflow:hidden;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary);text-overflow:ellipsis;white-space:nowrap}
.atlas-list{display:flex;flex-direction:column;gap:8px;max-height:180px;margin:0;padding:0;list-style:none;overflow-y:auto}
.atlas-item{display:flex;align-items:center;gap:10px;min-width:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.atlas-item-glyph{display:grid;place-items:center;flex:none;width:16px;height:16px}
.atlas-item-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-tertiary)}
.atlas-item[data-status="planned"] .atlas-item-dot{background:var(--atlas-cool)}
.atlas-item[data-status="dispatched"] .atlas-item-dot{background:var(--atlas-cool);animation:atlas-breathe 1.5s ease-in-out infinite}
.atlas-item[data-status="accepted"] .atlas-item-dot{background:var(--atlas-good)}
.atlas-item[data-status="changes-requested"] .atlas-item-dot,.atlas-item[data-status="returned"] .atlas-item-dot{background:var(--atlas-warm)}
.atlas-item-name{flex:none;min-width:0;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary-dimmed,var(--dsw-alias-label-secondary));font-weight:500}
.atlas-item-meta{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary)}
.atlas-message{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.atlas-workflow{display:flex;flex-direction:column;gap:9px;width:100%;min-width:0;margin-top:1px;padding:11px 12px 10px;border-radius:var(--dsw-radius-md,10px);background:color-mix(in srgb,var(--dsw-alias-label-primary) 3.2%,transparent);font-size:10.5px;line-height:15px;color:var(--dsw-alias-label-tertiary)}
.atlas-workflow+.atlas-foot{border-top:0;padding-top:2px}
.atlas-rail{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);align-items:start;gap:0;margin:0;padding:0;list-style:none}
.atlas-rail-step{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0;text-align:center}
.atlas-rail-step:not(:last-child)::after{content:"";position:absolute;top:6px;left:calc(50% + 9px);right:calc(-50% + 9px);height:1px;background:var(--dsw-alias-border-l1,rgba(127,127,127,.24));pointer-events:none}
.atlas-rail-step[data-state="done"]:not(:last-child)::after{background:color-mix(in srgb,var(--atlas-cool) 38%,var(--dsw-alias-border-l1,rgba(127,127,127,.24)))}
.atlas-rail-marker{position:relative;z-index:1;display:grid;place-items:center;flex:none;width:13px;height:13px;border-radius:50%;background:color-mix(in srgb,var(--dsw-specific-menu,var(--dsw-alias-bg-layer-1,#1c1e24)) 92%,var(--dsw-alias-label-primary) 3%);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l2,rgba(127,127,127,.35));color:var(--dsw-alias-label-tertiary)}
.atlas-rail-dot{width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.55}
.atlas-rail-step[data-state="done"] .atlas-rail-marker{background:color-mix(in srgb,var(--atlas-good) 18%,var(--dsw-specific-menu,var(--dsw-alias-bg-layer-1,#1c1e24)));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--atlas-good) 48%,transparent);color:var(--atlas-good)}
.atlas-rail-step[data-state="current"] .atlas-rail-marker{background:color-mix(in srgb,var(--atlas-cool) 16%,var(--dsw-specific-menu,var(--dsw-alias-bg-layer-1,#1c1e24)));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--atlas-cool) 55%,transparent),0 0 0 3px color-mix(in srgb,var(--atlas-cool) 12%,transparent);color:var(--atlas-cool)}
.atlas-rail-step[data-state="current"] .atlas-rail-dot{width:5px;height:5px;opacity:1}
.atlas-rail-label{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;line-height:15px;font-weight:450;letter-spacing:.01em;color:var(--dsw-alias-label-tertiary)}
.atlas-rail-step[data-state="done"] .atlas-rail-label{color:var(--dsw-alias-label-secondary)}
.atlas-rail-step[data-state="current"] .atlas-rail-label{color:var(--dsw-alias-label-primary);font-weight:500}
.atlas-rail-agents{display:flex;flex-direction:column;gap:6px;min-width:0}
.atlas-rail-agents-title{font-size:9.5px;line-height:13px;font-weight:550;letter-spacing:.05em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary)}
.atlas-rail-agent-list{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
.atlas-rail-agent{display:inline-flex;align-items:center;gap:5px;min-width:0;max-width:100%;height:24px;padding:0 8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-bg-base,#151517) 72%,transparent);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l1,rgba(127,127,127,.24));font-size:10.5px;line-height:15px;color:var(--dsw-alias-label-secondary)}
.atlas-rail-agent-dot{width:5px;height:5px;flex:none;border-radius:50%;background:var(--atlas-cool)}
.atlas-rail-agent[data-status="working"] .atlas-rail-agent-dot{animation:atlas-breathe 1.5s ease-in-out infinite}
.atlas-rail-agent[data-status="done"] .atlas-rail-agent-dot{background:var(--atlas-good)}
.atlas-rail-agent[data-status="stopped"] .atlas-rail-agent-dot{background:var(--atlas-warm)}
.atlas-rail-agent-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atlas-rail-agent-status{flex:none;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.atlas-empty{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary)}
.atlas-gate{display:flex;flex-direction:column;gap:8px;min-width:0;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24))}
.atlas-gate-head{display:flex;align-items:center;gap:8px;font-size:13px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary)}
.atlas-gate-head svg{flex:none;color:var(--atlas-warm)}
.atlas-gate-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-directive{display:block;margin:0;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-base,#0e1016);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px;font-weight:400;word-break:break-word;user-select:all;cursor:text}
.atlas-gate-actions{display:flex;flex-wrap:wrap;gap:8px}
.atlas-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 11px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:var(--dsw-radius-md,10px);background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:12px;line-height:1;font-weight:500;white-space:nowrap;cursor:pointer;transition:background .12s ease,color .12s ease,border-color .12s ease}
.atlas-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.10));color:var(--dsw-alias-label-primary)}
.atlas-btn[data-primary="true"]{border-color:color-mix(in srgb,var(--atlas-warm) 40%,var(--dsw-alias-border-l2,rgba(127,127,127,.35)));background:color-mix(in srgb,var(--atlas-warm) 13%,transparent);color:var(--dsw-alias-label-primary)}
.atlas-btn[data-primary="true"]:hover{background:color-mix(in srgb,var(--atlas-warm) 20%,transparent)}
.atlas-btn[data-success="true"]{color:var(--atlas-good)}
.atlas-copy-note{font-size:12px;line-height:18px;color:var(--atlas-warm)}
.atlas-foot{display:flex;align-items:center;flex-wrap:wrap;gap:5px 10px;min-width:0;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-meta{display:inline-flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;color:var(--dsw-alias-label-tertiary)}
.atlas-meta[data-offline="true"]{color:var(--atlas-warm)}
.atlas-sync-dot{width:5px;height:5px;flex:none;border-radius:50%;background:var(--atlas-good)}
.atlas-meta[data-offline="true"] .atlas-sync-dot{background:var(--atlas-warm)}
.atlas-foot-spacer{flex:1}
.atlas-icon-btn{appearance:none;display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.atlas-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.10));color:var(--dsw-alias-label-secondary)}
.atlas-icon-btn[data-spinning="true"] svg{animation:atlas-spin .72s linear infinite;transform-origin:50% 50%;will-change:transform}
.atlas-icon-btn:disabled{opacity:.55;cursor:default}
.atlas-error-note{font-size:12px;line-height:18px;color:var(--atlas-warm)}
.atlas-form{display:flex;flex-direction:column;gap:10px;min-width:0}
.atlas-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.atlas-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.atlas-field-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-select{appearance:none;-webkit-appearance:none;box-sizing:border-box;width:100%;height:32px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background-color:color-mix(in srgb,var(--dsw-alias-bg-base,#151517) 88%,var(--dsw-alias-label-primary) 4%);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12px;line-height:20px;cursor:pointer;transition:background-color .12s ease,border-color .12s ease}
.atlas-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left}
.atlas-select-value{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atlas-select-caret{display:grid;place-items:center;flex:none;color:var(--dsw-alias-label-tertiary);transition:transform .12s ease}
.atlas-select:hover:not(:disabled){border-color:var(--dsw-alias-border-l2,rgba(127,127,127,.35));background-color:color-mix(in srgb,var(--dsw-alias-bg-base,#151517) 82%,var(--dsw-alias-label-primary) 8%)}
.atlas-select:disabled{opacity:.55;cursor:default}
.atlas-select[aria-expanded="true"]{border-color:var(--dsw-alias-border-l2,rgba(127,127,127,.35));background-color:color-mix(in srgb,var(--dsw-alias-bg-base,#151517) 82%,var(--dsw-alias-label-primary) 8%)}
.atlas-select[aria-expanded="true"] .atlas-select-caret{transform:rotate(180deg)}
.atlas-select:focus-visible,.atlas-skill-option input:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary))}
.atlas-floating-layer{pointer-events:none}
.atlas-select-menu{position:fixed;z-index:120;box-sizing:border-box;padding:4px;overflow-y:auto;pointer-events:auto;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#1c1e24));box-shadow:var(--dsw-elevation-panel,0 8px 28px rgba(0,0,0,.3));color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12px;line-height:18px}
.atlas-select-option{appearance:none;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:30px;padding:6px 8px;border:0;border-radius:calc(var(--dsw-radius-md,10px) - 3px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;text-align:left;cursor:pointer}
.atlas-select-option:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.10));color:var(--dsw-alias-label-primary)}
.atlas-select-option[aria-selected="true"]{color:var(--dsw-alias-label-primary);font-weight:500}
.atlas-select-option:disabled{opacity:.45;cursor:default}
.atlas-select-option-label{min-width:0;overflow-wrap:anywhere}
.atlas-select-option svg{flex:none;color:var(--atlas-cool)}
.atlas-picked{display:flex;flex-direction:column;gap:2px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-picked strong{color:var(--dsw-alias-label-secondary);font-weight:500}
.atlas-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.atlas-leader-ready{margin-left:auto;text-align:right}
.atlas-btn[disabled]{opacity:.45;cursor:default}
.atlas-note{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-note[data-success="true"]{color:var(--atlas-good)}
.atlas-note[data-error="true"]{color:var(--atlas-warm)}
.atlas-staffing{display:flex;flex-direction:column;gap:10px;min-width:0;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24))}
.atlas-staffing-head{display:flex;flex-direction:column;gap:3px}
.atlas-staffing-title{font-size:13px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary)}
.atlas-staffing-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-team{display:flex;flex-direction:column;gap:8px;min-width:0}
.atlas-seat{display:flex;flex-direction:column;gap:8px;min-width:0;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:color-mix(in srgb,var(--dsw-alias-bg-base,#151517) 48%,transparent)}
.atlas-seat-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.atlas-seat-title{font-size:13px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary)}
.atlas-seat-role{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.atlas-triple{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.atlas-skills-details{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-skills-details>summary{cursor:pointer;user-select:none;width:max-content;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atlas-skills-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:5px 10px;max-height:130px;overflow:auto;margin-top:7px;padding:8px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-base,#151517)}
.atlas-skill-option{display:flex;align-items:flex-start;gap:6px;min-width:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:17px}
.atlas-skill-option input{flex:none;margin:3px 0 0;accent-color:var(--dsw-alias-label-secondary)}
@media (max-width:560px){.atlas-fields,.atlas-pair,.atlas-triple{grid-template-columns:1fr}.atlas-workflow{padding:10px 9px 9px}.atlas-rail-label{font-size:9.5px}.atlas-rail-agent{max-width:100%}}
.atlas-shimmer{position:relative;display:inline-grid;min-width:0;max-width:100%;vertical-align:top;--dsw-alias-label-shimmer:var(--dsw-alias-label-deep-diving-shimmer,var(--dsw-alias-label-primary,#f0f3f9));color:var(--dsw-alias-label-deep-diving,var(--dsw-alias-label-secondary,#a0aabd));font:inherit}
.atlas-shimmer-text{grid-area:1/1;display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.atlas-shimmer-deco{position:absolute;inset:0;overflow:clip;pointer-events:none;user-select:none}
.atlas-shimmer-sweep{position:absolute;inset:0;overflow:hidden;color:var(--dsw-alias-label-shimmer);-webkit-mask-image:linear-gradient(105deg,transparent 0%,#000 40% 60%,transparent 100%);mask-image:linear-gradient(105deg,transparent 0%,#000 40% 60%,transparent 100%);transform:translateX(-100%);animation:atlas-shimmer-sweep 1.5s steps(48,end) .3s infinite}
.atlas-shimmer-highlight{display:inline-block;width:100%;height:100%;white-space:nowrap;transform:translateX(100%);animation:atlas-shimmer-highlight 1.5s steps(48,end) .3s infinite}
@keyframes atlas-shimmer-sweep{0%{transform:translateX(-100%)}66.6667%,100%{transform:translateX(100%)}}
@keyframes atlas-shimmer-highlight{0%{transform:translateX(100%)}66.6667%,100%{transform:translateX(-100%)}}
@keyframes atlas-spin{to{transform:rotate(360deg)}}
@keyframes atlas-breathe{0%,100%{opacity:1}50%{opacity:.42}}
@media (prefers-reduced-motion:reduce){
  .atlas-shimmer-deco{display:none}
  .atlas-item[data-status="dispatched"] .atlas-item-dot,.atlas-rail-agent[data-status="working"] .atlas-rail-agent-dot,.atlas-icon-btn[data-spinning="true"] svg{animation:none}
}
.atlas-settings{display:flex;flex-direction:column;gap:16px;max-width:960px;padding:2px 2px 28px;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px;--atlas-warm:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a441) 38%,var(--dsw-alias-label-secondary,#adb2b8));--atlas-good:color-mix(in srgb,var(--dsw-alias-state-success-primary,#43bd78) 34%,var(--dsw-alias-label-secondary,#adb2b8));--atlas-cool:color-mix(in srgb,var(--dsw-alias-brand-primary,#4176e6) 28%,var(--dsw-alias-label-secondary,#adb2b8))}
.atlas-settings h2,.atlas-settings h3,.atlas-settings p{margin:0}
.atlas-settings-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.atlas-settings-title{font-size:18px;line-height:26px;font-weight:600;color:var(--dsw-alias-label-primary)}
.atlas-settings-desc{margin-top:4px!important;max-width:720px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.atlas-settings-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.atlas-tabs{display:flex;gap:18px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24))}
.atlas-tab{appearance:none;margin:0 0 -1px;padding:7px 2px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:13px;line-height:20px;font-weight:500;cursor:pointer}
.atlas-tab[aria-selected="true"]{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary,#4176e6)}
.atlas-tab:hover{color:var(--dsw-alias-label-secondary)}
.atlas-entity-list{display:flex;flex-direction:column;gap:8px}
.atlas-entity{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:color-mix(in srgb,var(--dsw-alias-bg-base,#151517) 36%,transparent)}
.atlas-entity-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.atlas-entity-name{font-size:14px;line-height:22px;font-weight:550;color:var(--dsw-alias-label-primary)}
.atlas-id{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);padding:1px 5px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 5%,transparent)}
.atlas-badge{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);padding:1px 7px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:999px;white-space:nowrap}
.atlas-badge[data-source="custom"]{color:var(--atlas-cool);border-color:color-mix(in srgb,var(--atlas-cool) 32%,transparent)}
.atlas-entity-desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.atlas-entity-meta{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.atlas-entity-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px}
.atlas-inline-editor{margin-top:4px}
.atlas-inline-editor>.atlas-settings-form{padding:10px 12px;background:color-mix(in srgb,var(--dsw-alias-bg-base,#151517) 28%,transparent)}
.atlas-settings .atlas-btn{height:28px;padding:0 10px}
.atlas-settings .atlas-btn[data-primary="true"]{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 20%,var(--dsw-alias-border-l2,rgba(127,127,127,.35)));background:color-mix(in srgb,var(--dsw-alias-label-primary) 10%,var(--dsw-alias-bg-layer-1,#1c1e24));color:var(--dsw-alias-label-primary)}
.atlas-settings .atlas-btn[data-primary="true"]:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 16%,var(--dsw-alias-bg-layer-1,#1c1e24))}
.atlas-btn[data-danger="true"]{color:var(--atlas-warm);border-color:color-mix(in srgb,var(--atlas-warm) 38%,var(--dsw-alias-border-l2,rgba(127,127,127,.35)))}
.atlas-settings-form{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:color-mix(in srgb,var(--dsw-alias-bg-base,#151517) 46%,transparent)}
.atlas-settings-form h3{font-size:14px;line-height:22px;font-weight:550;color:var(--dsw-alias-label-primary)}
.atlas-local-read{display:flex;flex-direction:column;gap:3px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:color-mix(in srgb,var(--dsw-alias-label-primary) 3%,transparent)}
.atlas-input,.atlas-textarea{box-sizing:border-box;width:100%;padding:6px 9px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-base,#151517);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px}
.atlas-input:disabled{color:var(--dsw-alias-label-tertiary);opacity:.8}
.atlas-textarea{min-height:132px;resize:vertical}
.atlas-input:focus-visible,.atlas-textarea:focus-visible,.atlas-tab:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary,#4176e6));outline-offset:1px}
.atlas-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.atlas-checkgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:6px 12px;max-height:140px;overflow:auto;padding:9px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-base,#151517)}
.atlas-check{display:flex;align-items:flex-start;gap:6px;min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.atlas-check input{flex:none;margin:2px 0 0;accent-color:var(--dsw-alias-label-secondary)}
.atlas-check>span,.atlas-skill-option>span{min-width:0;overflow-wrap:anywhere}
.atlas-skill-tags{display:flex;flex-wrap:wrap;gap:6px}
.atlas-tag{font-size:11px;line-height:16px;padding:2px 7px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.atlas-tag[data-missing="true"],.atlas-skill-option[data-missing="true"]>span{color:var(--dsw-alias-label-tertiary);opacity:.72}
.atlas-tag[data-missing="true"]{background:transparent;border:1px dashed var(--dsw-alias-border-l1,rgba(127,127,127,.24))}
.atlas-skill-option[data-missing="true"] input{cursor:not-allowed}
.atlas-advisory{display:flex;flex-direction:column;gap:4px}
.atlas-settings-empty{padding:18px 0;color:var(--dsw-alias-label-tertiary);font-size:13px}
.atlas-notice{font-size:12px;line-height:18px;color:var(--atlas-good)}
.atlas-form-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.atlas-audit-run>summary{display:flex;align-items:center;gap:8px;flex-wrap:wrap;cursor:pointer;list-style:none;min-width:0}
.atlas-audit-run>summary::-webkit-details-marker{display:none}
.atlas-audit-run>summary::before{content:"›";color:var(--dsw-alias-label-tertiary);font-size:14px;line-height:1}
.atlas-audit-run[open]>summary::before{content:"⌄"}
.atlas-audit-when{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:12px;white-space:nowrap}
.atlas-audit-body{display:flex;flex-direction:column;gap:12px;padding-top:10px;margin-top:2px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24))}
.atlas-audit-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.atlas-audit-title{font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-bottom:4px!important}
.atlas-audit-item{display:flex;flex-direction:column;gap:2px;padding:6px 0;border-bottom:1px solid color-mix(in srgb,var(--dsw-alias-border-l1,rgba(127,127,127,.24)) 70%,transparent);font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.atlas-audit-item:last-child{border-bottom:0}
.atlas-audit-item strong{font-weight:550;color:var(--dsw-alias-label-primary)}
.atlas-audit-sub{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.atlas-audit-issues{margin:0;padding:8px 10px;border:1px solid color-mix(in srgb,var(--atlas-warm) 42%,transparent);border-radius:var(--dsw-radius-md,10px);color:var(--atlas-warm);font-size:12px;line-height:18px}
.atlas-import textarea{min-height:150px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:18px}
.atlas-settings-overlay{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:24px;background:color-mix(in srgb,#000 46%,transparent);pointer-events:auto}
.atlas-settings-modal{width:min(980px,100%);max-height:min(88vh,920px);overflow:auto;box-sizing:border-box;padding:16px 18px 8px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));border-radius:var(--dsw-radius-xl,16px);background:var(--dsw-alias-bg-layer-2,#1c1e24);box-shadow:var(--dsw-elevation-panel,0 16px 48px rgba(0,0,0,.36));color:var(--dsw-alias-label-primary)}
.atlas-settings-modal-head{display:flex;justify-content:flex-end;margin-bottom:-8px}
@media (max-width:680px){.atlas-form-grid{grid-template-columns:1fr}}
@media (max-width:680px){.atlas-audit-grid{grid-template-columns:1fr}}
`;

    function icon(name, size = 14) {
      const common = {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      };
      if (name === 'chevronDown') return h('svg', common, h('path', { d: 'm6 9 6 6 6-6' }));
      if (name === 'chevronUp') return h('svg', common, h('path', { d: 'm6 15 6-6 6 6' }));
      if (name === 'refresh') return h('svg', common,
        h('path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }),
        h('path', { d: 'M21 3v5h-5' }),
        h('path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }),
        h('path', { d: 'M8 16H3v5' }),
      );
      if (name === 'settings') return h('svg', common,
        h('path', { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z' }),
        h('circle', { cx: 12, cy: 12, r: 3 }),
      );
      if (name === 'user') return h('svg', common,
        h('circle', { cx: 12, cy: 7, r: 4 }),
        h('path', { d: 'M20 21a8 8 0 0 0-16 0' }),
      );
      if (name === 'users') return h('svg', common,
        h('path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }),
        h('circle', { cx: 9, cy: 7, r: 4 }),
        h('path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' }),
      );
      if (name === 'book') return h('svg', common,
        h('path', { d: 'M2 5.5A2.5 2.5 0 0 1 4.5 3H11v17H4.5A2.5 2.5 0 0 0 2 22.5Z' }),
        h('path', { d: 'M22 5.5A2.5 2.5 0 0 0 19.5 3H13v17h6.5a2.5 2.5 0 0 1 2.5 2.5Z' }),
      );
      if (name === 'cpu') return h('svg', common,
        h('rect', { x: 5, y: 5, width: 14, height: 14, rx: 2 }),
        h('rect', { x: 9, y: 9, width: 6, height: 6, rx: 1 }),
        h('path', { d: 'M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3' }),
      );
      if (name === 'history') return h('svg', common,
        h('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }),
        h('path', { d: 'M3 3v5h5M12 7v5l3 2' }),
      );
      if (name === 'copy') return h('svg', common, h('rect', { x: 8, y: 8, width: 11, height: 11, rx: 2.4 }), h('path', { d: 'M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8' }));
      if (name === 'check') return h('svg', common, h('path', { d: 'm5 12.5 4.2 4.2L19 6.8' }));
      if (name === 'arrowUp') return h('svg', common, h('path', { d: 'M12 19V5M6 11l6-6 6 6' }));
      if (name === 'shield') return h('svg', common, h('path', { d: 'M12 3 5.5 5.7v5.6c0 4.1 2.7 7.5 6.5 9.7 3.8-2.2 6.5-5.6 6.5-9.7V5.7L12 3Z' }), h('path', { d: 'm8.8 12 2.1 2.1 4.4-4.6' }));
      return h('svg', common, h('path', { d: 'M5 12h14M13 6l6 6-6 6' }));
    }

    function BrandGlyph({ size = 16 } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('rect', { x: 3.5, y: 4, width: 17, height: 4, rx: 1.6 }),
        h('rect', { x: 3.5, y: 10, width: 7.3, height: 4, rx: 1.6 }),
        h('rect', { x: 13.2, y: 10, width: 7.3, height: 4, rx: 1.6 }),
        h('rect', { x: 3.5, y: 16, width: 17, height: 4, rx: 1.6 }),
      );
    }

    function SettingsSectionIcon({ size = 16 }) {
      return h(BrandGlyph, { size });
    }

    function commandGlyph(glyph) {
      return function AtlasCommandGlyph({ size = 16 } = {}) {
        return glyph === 'brand' ? h(BrandGlyph, { size }) : icon(glyph, size);
      };
    }

    const COMMAND_ICONS = {
      atlas: commandGlyph('brand'),
      settings: commandGlyph('settings'),
      leader: commandGlyph('users'),
      people: commandGlyph('user'),
      models: commandGlyph('cpu'),
      skills: commandGlyph('book'),
      history: commandGlyph('history'),
    };

    function ShimmerText({ text, active }) {
      return h('span', { className: 'atlas-shimmer', 'data-active': active ? 'true' : 'false' },
        h('span', { className: 'atlas-shimmer-text' }, text),
        active ? h('span', { className: 'atlas-shimmer-deco', 'aria-hidden': 'true' },
          h('span', { className: 'atlas-shimmer-sweep' }, h('span', { className: 'atlas-shimmer-highlight' }, text))) : null,
      );
    }

    function useLocale(ctx) {
      const locale = (() => { try { return ctx.get ? ctx.get('locale') : ctx.locale; } catch { return undefined; } })();
      const read = () => String(locale?.getSnapshot?.().active ?? 'en').toLowerCase();
      const [lang, setLang] = useState(read);
      useEffect(() => {
        let off;
        try { off = locale?.subscribe?.(() => setLang(read())); } catch { /* optional locale service */ }
        return () => { if (typeof off === 'function') off(); };
      }, [locale]);
      return lang.startsWith('zh') ? 'zh' : 'en';
    }

    function actionOf(run, t) {
      if (run.pendingChange) return t.actions.replan;
      if (run.stage === 'execute' && Array.isArray(run.lanes) && run.lanes.some(l => l.role !== 'lead') && run.lanes.every(l => l.role === 'lead' || l.status === 'accepted')) return t.actions.executeReady;
      return t.actions[run.stage] || run.nextAction || '';
    }

    function relTime(iso, now, lang) {
      const then = new Date(iso).getTime();
      if (!Number.isFinite(then)) return '';
      const s = Math.max(0, Math.floor((now - then) / 1000));
      if (s < 5) return lang === 'zh' ? '刚刚' : 'just now';
      if (s < 60) return lang === 'zh' ? `${s} 秒前` : `${s}s ago`;
      const m = Math.floor(s / 60);
      if (m < 60) return lang === 'zh' ? `${m} 分钟前` : `${m}m ago`;
      const hr = Math.floor(m / 60);
      if (hr < 24) return lang === 'zh' ? `${hr} 小时前` : `${hr}h ago`;
      const d = Math.floor(hr / 24);
      return lang === 'zh' ? `${d} 天前` : `${d}d ago`;
    }

    async function copyText(text) {
      try {
        if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
      } catch { /* fall back below */ }
      try {
        const area = document.createElement('textarea');
        area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
        document.body.appendChild(area); area.select();
        const ok = document.execCommand?.('copy') === true;
        document.body.removeChild(area);
        return ok;
      } catch { return false; }
    }

    async function postJson(url, body) {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      let data = null;
      try { data = await res.json(); } catch { /* non-JSON failure */ }
      if (!res.ok || data?.ok === false) throw new Error(data?.error ?? `HTTP ${res.status}`);
      return data;
    }

    function AtlasHeader({ t, status, detail, live, open, panelId, onToggle, label }) {
      return h('button', {
        type: 'button', className: 'atlas-head', 'aria-expanded': open, 'aria-controls': panelId,
        'aria-label': label, title: open ? t.hide : t.show, onClick: onToggle,
      },
        h('span', { className: 'atlas-glyph', 'aria-hidden': 'true' }, h(BrandGlyph)),
        h('span', { className: 'atlas-title' }, t.brand),
        h('span', { className: 'atlas-summary-text' },
          live ? h(ShimmerText, { text: status, active: true }) : status,
          detail ? ` · ${detail}` : '',
        ),
        h('span', { className: 'atlas-chevron', 'aria-hidden': 'true' }, icon(open ? 'chevronDown' : 'chevronUp', 14)),
      );
    }

    const MIN_REFRESH_SPIN_MS = 650;

    function RefreshButton({ t, refreshing, onRefresh }) {
      return h('button', {
        type: 'button', className: 'atlas-icon-btn', onClick: onRefresh, title: refreshing ? `${t.refresh}…` : t.refresh,
        'aria-label': t.refresh, 'aria-busy': refreshing ? 'true' : undefined, disabled: refreshing,
        'data-spinning': refreshing ? 'true' : undefined, 'data-action': 'refresh',
      }, icon('refresh', 15));
    }

    function SettingsButton({ t, onOpenSettings }) {
      return h('button', {
        type: 'button', className: 'atlas-icon-btn', onClick: onOpenSettings, title: t.settings, 'aria-label': t.settings,
        disabled: typeof onOpenSettings !== 'function', 'data-action': 'settings',
      }, icon('settings', 15));
    }

    function WorkflowRail({ t, run, organization }) {
      const labels = t.idlePath.split(/\s*→\s*/);
      let current = -1;
      if (run) {
        if (run.stage === 'done') current = labels.length;
        else if (run.stage === 'align') current = 0;
        else if (run.stage === 'branch' || run.stage === 'lead_review') current = 1;
        else if (run.stage === 'human_plan') current = 2;
        else if (run.stage === 'execute') current = 3;
        else if (run.stage === 'deliver') current = 4;
        else if (run.stage === 'retrospective') current = 5;
      }
      const kinds = run?.stage === 'execute' ? ['worker'] : run?.stage === 'branch' || run?.stage === 'lead_review' ? ['planner', 'reviewer'] : [];
      const stageAgents = kinds.length ? (run.assignments ?? []).filter(agent => kinds.includes(agent.kind)) : [];
      const working = stageAgents.filter(agent => !agent.stopReason);
      const recent = stageAgents.filter(agent => agent.stopReason).slice(-3);
      const shown = working.length ? working : recent;
      const employeeName = id => organization?.employees?.find(employee => employee.id === id)?.name ?? id ?? '—';
      const kindLabel = kind => kind === 'planner' ? t.planner : kind === 'worker' ? t.worker : t.reviewer;
      return h('section', { className: 'atlas-workflow', 'data-workflow': 'true', 'data-stage': run?.stage ?? 'idle', role: 'group', 'aria-label': t.workflowRail },
        h('ol', { className: 'atlas-rail' }, labels.map((label, index) => {
          let state = 'pending';
          if (run) {
            if (current >= labels.length || index < current) state = 'done';
            else if (index === current) state = 'current';
          }
          return h('li', { key: `rail-${index}`, className: 'atlas-rail-step', 'data-state': state, 'aria-current': state === 'current' ? 'step' : undefined },
            h('span', { className: 'atlas-rail-marker', 'aria-hidden': 'true' }, state === 'done' ? icon('check', 10) : h('span', { className: 'atlas-rail-dot' })),
            h('span', { className: 'atlas-rail-label' }, label),
          );
        })),
        shown.length ? h('div', { className: 'atlas-rail-agents', 'aria-live': 'polite', 'data-live-agents': 'true' },
          h('span', { className: 'atlas-rail-agents-title' }, working.length ? t.liveAgents : t.recentAgents),
          h('div', { className: 'atlas-rail-agent-list' }, shown.map(agent => {
            const status = !agent.stopReason ? t.agentWorking : agent.stopReason === 'completed' ? t.agentDone : t.agentStopped;
            const state = !agent.stopReason ? 'working' : agent.stopReason === 'completed' ? 'done' : 'stopped';
            return h('span', { key: agent.childId, className: 'atlas-rail-agent', 'data-status': state, title: agent.stopReason ?? '' },
              h('span', { className: 'atlas-rail-agent-dot', 'aria-hidden': 'true' }),
              h('span', { className: 'atlas-rail-agent-text' }, `${kindLabel(agent.kind)}${agent.laneId ? ` · ${agent.laneId}` : ''} → ${employeeName(agent.employee)}`),
              h('span', { className: 'atlas-rail-agent-status' }, status),
            );
          })),
        ) : null,
      );
    }

    function IdleCard({ lang, t, lastSync, error, refreshing, onRefresh, onOpenSettings, now, organization, organizationError, pendingLeader, leaderDraft, onLeaderDraft, onSelectLeader, onClearLeader, leaderSaving, leaderClearing, leaderNotice, leaderError }) {
      const [open, setOpen] = useState(false);
      const panelId = 'atlas-panel-idle';
      const syncText = error ? t.offline : lastSync ? `${t.updated} ${relTime(new Date(lastSync).toISOString(), now, lang)}` : t.syncing;
      const companies = organization?.companies ?? [];
      const employees = organization?.employees ?? [];
      const draft = leaderDraft ?? (pendingLeader ? { companyId: pendingLeader.companyId ?? '', leaderId: pendingLeader.leaderId }
        : employees.length ? { companyId: '', leaderId: (employees.find(employee => employee.id === 'tech-lead') ?? employees[0]).id } : null);
      const company = companies.find(c => c.id === draft?.companyId) ?? null;
      const leader = employees.find(employee => employee.id === draft?.leaderId) ?? null;
      // Suggested skills are read-only hints; only skills installed and model-invocable here are offered for confirmation.
      const installedNames = new Set((organization?.installedSkills ?? []).filter(skill => skill.modelInvocable !== false).map(skill => skill.name));
      const suggestedSkills = leader?.recommendedSkills ?? [];
      const saved = Boolean(pendingLeader && draft && pendingLeader.leaderId === draft.leaderId && (pendingLeader.companyId ?? '') === (draft.companyId ?? ''));
      return h('section', {
        className: 'atlas-card', role: 'region', 'aria-label': t.brand,
        'data-tone': 'idle', 'data-idle': 'true', 'data-open': open ? 'true' : 'false',
      },
        h('div', { className: 'atlas-body' },
          h(AtlasHeader, { t, status: t.idleSummary, live: false, open, panelId, onToggle: () => setOpen(v => !v), label: `${t.brand}: ${t.idleSummary}. ${open ? t.hide : t.show}` }),
          open ? h('div', { className: 'atlas-content', id: panelId },
            !organization && !organizationError ? h('p', { className: 'atlas-message' }, t.loadingTeam) : null,
            organizationError ? h('div', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, organizationError) : null,
            employees.length ? h('div', { className: 'atlas-form' },
              h('p', { className: 'atlas-message' }, t.idleAction),
              h('div', { className: 'atlas-fields' },
                h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.chooseLeader),
                  h(AtlasSelect, {
                    className: 'atlas-select', value: draft?.leaderId ?? '',
                    onChange: event => { if (draft) onLeaderDraft({ companyId: draft.companyId ?? '', leaderId: event.target.value }); },
                  }, employees.map(employee => h('option', { key: employee.id, value: employee.id }, employee.name))),
                ),
                h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.chooseCompany),
                  h(AtlasSelect, {
                    className: 'atlas-select', value: draft?.companyId ?? '',
                    onChange: event => { if (draft) onLeaderDraft({ companyId: event.target.value, leaderId: draft.leaderId ?? '' }); },
                  }, [
                    h('option', { key: '__none__', value: '' }, t.chooseNoCompany),
                    ...companies.map(c => h('option', { key: c.id, value: c.id }, c.name)),
                  ]),
                ),
              ),
              h('p', { className: 'atlas-note' }, t.companyOptionalHint),
              leader ? h('div', { className: 'atlas-picked' },
                h('strong', null, `${leader.name}${company ? ` · ${company.name}` : ''}`),
                h('span', null, leader.description || company?.description || ''),
                leader.skills?.length ? h('span', null, `${t.skills} · ${leader.skills.join(' · ')} · ${t.recommended}`)
                  : suggestedSkills.length ? h('span', { className: 'atlas-skill-tags', 'data-advisory': 'true' },
                    h('span', null, `${t.skills} · ${t.recommended}`),
                    suggestedSkills.map(name => h('span', { key: name, className: 'atlas-tag', 'data-missing': installedNames.has(name) ? undefined : 'true' }, installedNames.has(name) ? name : `${name} · ${t.recommendedMissing}`)),
                  ) : null,
              ) : null,
              h('div', { className: 'atlas-actions' },
                h('button', {
                  type: 'button', className: 'atlas-btn', 'data-primary': saved ? undefined : 'true',
                  disabled: leaderSaving || leaderClearing || saved || !leader, onClick: () => onSelectLeader(draft),
                }, leaderSaving ? t.saving : saved ? t.leaderSet : t.confirmLeader),
                pendingLeader ? h('button', {
                  type: 'button', className: 'atlas-btn', 'data-danger': 'true',
                  disabled: leaderSaving || leaderClearing || !onClearLeader, onClick: () => onClearLeader?.(),
                }, leaderClearing ? t.clearing : t.clearLeader) : null,
                saved ? h('span', { className: 'atlas-note atlas-leader-ready', 'data-success': 'true', role: 'status' }, t.leaderSaved) : null,
              ),
              leaderNotice ? h('div', { className: 'atlas-note', 'data-success': 'true', role: 'status' }, leaderNotice) : null,
              leaderError ? h('div', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, leaderError) : null,
            ) : null,
            employees.length ? h(WorkflowRail, { t, run: null, organization }) : null,
            h('div', { className: 'atlas-foot' },
              h('span', { className: 'atlas-meta', 'data-offline': error ? 'true' : undefined }, h('span', { className: 'atlas-sync-dot', 'aria-hidden': 'true' }), h('span', null, syncText)),
              h('span', { className: 'atlas-meta' }, t.idleZero),
              h('span', { className: 'atlas-foot-spacer' }),
              h(SettingsButton, { t, onOpenSettings }),
              h(RefreshButton, { t, refreshing, onRefresh }),
            ),
            error ? h('div', { className: 'atlas-error-note', role: 'status' }, `${t.offline}. ${t.errorRetry}`) : null,
          ) : null,
        ),
      );
    }

    function StaffingPanel({ run, t, organization, onConfirm, saving, error }) {
      const original = run.staffing?.assignments ?? {};
      const normalize = value => ({
        plannerEmployeeId: value.plannerEmployeeId ?? value.employeeId ?? '',
        plannerSkills: [...(value.plannerSkills ?? value.skills ?? [])],
        workerEmployeeId: value.workerEmployeeId ?? value.employeeId ?? '',
        workerSkills: [...(value.workerSkills ?? value.skills ?? [])],
        reviewerEmployeeId: value.reviewerEmployeeId ?? '',
        reviewerSkills: [...(value.reviewerSkills ?? [])],
      });
      const [draft, setDraft] = useState(() => Object.fromEntries(Object.entries(original).map(([id, value]) => [id, normalize(value)])));
      const companyId = run.staffing?.companyId ?? run.company?.id ?? null;
      const company = companyId ? organization?.companies?.find(c => c.id === companyId) ?? null : null;
      const companyMissing = Boolean(companyId && !company);
      const employees = company ? company.employees.map(id => organization.employees.find(e => e.id === id)).filter(Boolean) : (organization?.employees ?? []);
      const installed = (organization?.installedSkills ?? []).filter(skill => skill.modelInvocable !== false);
      const installedNames = new Set(installed.map(skill => skill.name));
      // Bound skills win; otherwise advisory recommendations become defaults only when installed and model-invocable here.
      const employeeSkills = employee => employee?.skills?.length ? [...employee.skills] : (employee?.recommendedSkills ?? []).filter(name => installedNames.has(name));
      const byId = new Map(employees.map(e => [e.id, e]));
      const skillKey = side => side === 'planner' ? 'plannerSkills' : side === 'worker' ? 'workerSkills' : 'reviewerSkills';
      const toggleSkill = (laneId, side, name) => {
        setDraft(prev => {
          const cur = prev[laneId] ?? {};
          const key = skillKey(side);
          const list = cur[key] ?? [];
          return { ...prev, [laneId]: { ...cur, [key]: list.includes(name) ? list.filter(s => s !== name) : [...list, name] } };
        });
      };
      const chooseEmployee = (laneId, side, id) => {
        const chosen = byId.get(id);
        setDraft(prev => {
          const cur = prev[laneId] ?? {};
          if (side === 'reviewer') {
            return { ...prev, [laneId]: { ...cur, reviewerEmployeeId: id, reviewerSkills: employeeSkills(chosen) } };
          }
          const nextPlanner = side === 'planner' ? id : cur.plannerEmployeeId;
          const nextWorker = side === 'worker' ? id : cur.workerEmployeeId;
          let reviewerId = cur.reviewerEmployeeId;
          let reviewerSkills = [...(cur.reviewerSkills ?? [])];
          if (reviewerId === nextPlanner || reviewerId === nextWorker) {
            const fallback = original[laneId]?.reviewerEmployeeId;
            const alternative = employees.find(employee => employee.id !== nextPlanner && employee.id !== nextWorker && employee.id === fallback)
              ?? employees.find(employee => employee.id !== nextPlanner && employee.id !== nextWorker);
            reviewerId = alternative?.id ?? '';
            reviewerSkills = employeeSkills(alternative);
          }
          return {
            ...prev,
            [laneId]: {
              ...cur,
              [`${side}EmployeeId`]: id, [skillKey(side)]: employeeSkills(chosen),
              reviewerEmployeeId: reviewerId, reviewerSkills,
            },
          };
        });
      };
      const skillChooser = (laneId, side, selected, employee, roleLabel) => {
        const bound = employee?.skills ?? [];
        const suggested = employee?.recommendedSkills ?? [];
        const hint = bound.length ? ` · ${t.recommended}` : suggested.length ? ` · ${t.recommended} · ${t.advisoryLabel}` : '';
        const names = [...new Set([...bound, ...suggested, ...installed.map(s => s.name), ...selected])];
        if (!names.length) return h('div', { className: 'atlas-note' }, t.noSkills);
        return h('details', { className: 'atlas-skills-details' },
          h('summary', null, `${roleLabel} · ${t.skills} · ${selected.length}${hint}`),
          h('div', { className: 'atlas-skills-list' }, names.map(name => {
            // Explicitly bound skills keep their previous checkbox behavior. Missing advisory names stay visible but cannot be selected, and never enter the submitted draft.
            const boundHere = bound.includes(name);
            const missing = !boundHere && suggested.includes(name) && !installedNames.has(name);
            const offered = boundHere || (suggested.includes(name) && installedNames.has(name));
            return h('label', { key: name, className: 'atlas-skill-option', 'data-missing': missing ? 'true' : undefined, 'data-recommended': offered ? 'true' : undefined },
              h('input', { type: 'checkbox', checked: selected.includes(name), disabled: missing, onChange: () => toggleSkill(laneId, side, name) }),
              h('span', null, missing ? `${name} · ${t.recommendedMissing}` : offered ? `${name} · ${t.recommended}` : name),
            );
          })),
        );
      };
      if (!run.lanes?.length) return h('div', { className: 'atlas-staffing' }, h('p', { className: 'atlas-note' }, t.teamEmpty));
      return h('div', { className: 'atlas-staffing', role: 'group', 'aria-label': t.staffingTitle },
        h('div', { className: 'atlas-staffing-head' },
          h('span', { className: 'atlas-staffing-title' }, t.staffingTitle),
          h('span', { className: 'atlas-staffing-hint' }, t.staffingHint),
          h('span', { className: 'atlas-note' }, `${t.leaderLabel} · ${run.leader?.name ?? t.noLeader}${company ? ` · ${company.name}` : ` · ${t.chooseNoCompany}`}`),
        ),
        companyMissing ? h('div', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, 'Company preset unavailable') : h('div', { className: 'atlas-team' },
          run.lanes.map(lane => {
            const sel = draft[lane.id] ?? {};
            const planner = byId.get(sel.plannerEmployeeId);
            const worker = byId.get(sel.workerEmployeeId);
            const reviewer = byId.get(sel.reviewerEmployeeId);
            const reviewerOptions = employees.filter(employee => employee.id !== sel.plannerEmployeeId && employee.id !== sel.workerEmployeeId);
            return h('div', { key: lane.id, className: 'atlas-seat' },
              h('div', { className: 'atlas-seat-head' },
                h('span', { className: 'atlas-seat-title' }, t.staffingFor.replace('{lane}', lane.id).replace('{role}', lane.role)),
                lane.planSummary ? h('span', { className: 'atlas-seat-role', title: lane.planSummary }, lane.planSummary) : null,
              ),
              h('div', { className: 'atlas-triple' },
                h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.planner),
                  h(AtlasSelect, { className: 'atlas-select', value: sel.plannerEmployeeId ?? '', onChange: event => chooseEmployee(lane.id, 'planner', event.target.value) },
                    employees.map(employee => h('option', { key: employee.id, value: employee.id }, employee.name)),
                  ),
                ),
                h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.worker),
                  h(AtlasSelect, { className: 'atlas-select', value: sel.workerEmployeeId ?? '', onChange: event => chooseEmployee(lane.id, 'worker', event.target.value) },
                    employees.map(employee => h('option', { key: employee.id, value: employee.id }, employee.name)),
                  ),
                ),
                h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.reviewer),
                  h(AtlasSelect, { className: 'atlas-select', value: sel.reviewerEmployeeId ?? '', onChange: event => chooseEmployee(lane.id, 'reviewer', event.target.value) },
                    reviewerOptions.map(employee => h('option', { key: employee.id, value: employee.id }, employee.name)),
                  ),
                ),
              ),
              h('div', { className: 'atlas-triple' },
                skillChooser(lane.id, 'planner', sel.plannerSkills ?? [], planner, t.planner),
                skillChooser(lane.id, 'worker', sel.workerSkills ?? [], worker, t.worker),
                skillChooser(lane.id, 'reviewer', sel.reviewerSkills ?? [], reviewer, t.reviewer),
              ),
            );
          }),
        ),
        error ? h('div', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, error) : null,
        h('div', { className: 'atlas-actions' },
          h('button', { type: 'button', className: 'atlas-btn', 'data-primary': 'true', disabled: saving || companyMissing, onClick: () => onConfirm(run.id, draft) }, saving ? t.confirmingTeam : t.confirmTeam),
        ),
      );
    }

    function RunCard({ run, lang, t, now, onRefresh, onOpenSettings, refreshing, lastSync, error, inputActions, organization, onConfirmStaffing, staffingSaving, staffingError, onCancelPlan, planCancelling, planCancelError, onArchive, archiving, archiveError }) {
      const gateText = run.confirmations?.[lang] || run.confirmation || null;
      const pendingStaffing = run.staffing?.status === 'pending';
      const autoOpen = Boolean(gateText || pendingStaffing);
      const [open, setOpen] = useState(() => autoOpen);
      const [copied, setCopied] = useState(false);
      const [inserted, setInserted] = useState(false);
      const [copyFailed, setCopyFailed] = useState(false);
      const wasGate = useRef(autoOpen);
      const timers = useRef([]);
      const panelId = `atlas-panel-${run.id}`;
      const live = LIVE_STAGES.has(run.stage) && !pendingStaffing;
      const lanes = Array.isArray(run.lanes) ? run.lanes : [];
      const revisionWaiting = run.stage === 'branch' && lanes.some(lane => lane.status === 'changes-requested');
      const stageLabel = pendingStaffing ? t.staffingTitle : revisionWaiting ? t.stages.changesRequested : (t.stages[run.stage] || run.stage);
      const summary = `${stageLabel} · ${run.title}`;
      const agents = run.agents || { used: 0, running: 0, limit: 16 };
      const reviewWord = source => source === 'spawned' ? t.reviewSpawned : (source ? t.reviewAuthored : '');
      const laneSub = lane => {
        const bits = [t.laneStatus[lane.status] || lane.status];
        if (lane.planVersion) bits.push(t.planVersion.replace('{v}', String(lane.planVersion)));
        if (lane.review) { const reviewed = reviewWord(lane.reviewSource || 'authored'); if (reviewed) bits.push(reviewed); }
        return bits.join(' · ');
      };
      const remember = (fn, ms) => { const id = setTimeout(fn, ms); timers.current.push(id); };
      useEffect(() => () => { for (const id of timers.current) clearTimeout(id); }, []);
      useEffect(() => {
        if (autoOpen && !wasGate.current) setOpen(true);
        wasGate.current = autoOpen;
      }, [autoOpen]);
      const onCopy = async () => {
        if (!gateText) return;
        const ok = await copyText(gateText);
        if (ok) { setCopied(true); setCopyFailed(false); remember(() => setCopied(false), 1800); }
        else { setCopyFailed(true); setCopied(false); }
      };
      const onInsert = () => {
        if (!gateText || !inputActions?.setDraft) return;
        try {
          inputActions.setDraft(gateText);
          setInserted(true);
          remember(() => setInserted(false), 1800);
        } catch { setInserted(false); }
      };
      const nextText = pendingStaffing ? t.staffingHint : revisionWaiting ? t.revisionWaiting : actionOf(run, t);
      const syncText = error ? t.offline : lastSync ? `${t.updated} ${relTime(new Date(lastSync).toISOString(), now, lang)}` : t.syncing;
      const tone = gateText || pendingStaffing ? 'attention' : run.stage === 'done' ? 'success' : 'neutral';
      const headLabel = `${t.brand}: ${summary}. ${open ? t.hide : t.show}`;
      const laneCount = t.lanesCount.replace('{n}', String(lanes.length));
      const agentUsage = t.agentUsage.replace('{used}', String(agents.used ?? 0)).replace('{limit}', String(agents.limit ?? 16)).replace('{running}', String(agents.running ?? 0));
      return h('section', {
        className: 'atlas-card', role: 'region', 'aria-label': `${t.brand}: ${run.title}`,
        'data-tone': tone, 'data-live': live ? 'true' : 'false', 'data-open': open ? 'true' : 'false', 'data-stage': run.stage,
      },
        h('div', { className: 'atlas-body' },
          h(AtlasHeader, { t, status: stageLabel, detail: run.title, live, open, panelId, onToggle: () => setOpen(v => !v), label: headLabel }),
          open ? h('div', { className: 'atlas-content', id: panelId },
            h('div', { className: 'atlas-next' },
              h('span', { className: 'atlas-next-icon', 'aria-hidden': 'true' }, icon(tone === 'attention' ? 'shield' : tone === 'success' ? 'check' : 'arrow', 14)),
              h('span', { className: 'atlas-next-copy' },
                h('span', { className: 'atlas-next-label' }, t.next),
                h('span', { className: 'atlas-next-text' }, nextText),
              ),
            ),
            pendingStaffing ? h(StaffingPanel, {
              key: `staffing-${run.id}-${run.staffing?.proposedAt ?? ''}`,
              run, t, organization, saving: staffingSaving, error: staffingError,
              onConfirm: onConfirmStaffing,
            }) : null,
            gateText ? h('div', { className: 'atlas-gate', role: 'group', 'aria-label': t.approval },
              h('div', { className: 'atlas-gate-head' }, icon('shield', 14), h('span', null, t.approval)),
              h('p', { className: 'atlas-gate-hint' }, t.approvalHint),
              h('p', { className: 'atlas-directive', tabIndex: 0, onClick: onCopy, title: t.copy }, gateText),
              h('div', { className: 'atlas-gate-actions' },
                inputActions?.setDraft ? h('button', { type: 'button', className: 'atlas-btn', 'data-primary': 'true', onClick: onInsert, 'aria-live': 'polite' }, icon(inserted ? 'check' : 'arrowUp', 13), inserted ? t.inserted : t.insert) : null,
                h('button', { type: 'button', className: 'atlas-btn', 'data-success': copied ? 'true' : undefined, onClick: onCopy, 'aria-live': 'polite' }, icon(copied ? 'check' : 'copy', 13), copied ? t.copied : t.copy),
                run.stage === 'human_plan' && run.approval && onCancelPlan ? h('button', {
                  type: 'button', className: 'atlas-btn', 'data-danger': 'true', disabled: planCancelling === true, onClick: onCancelPlan,
                }, planCancelling ? t.cancellingPlan : t.cancelPlan) : null,
              ),
              copyFailed ? h('div', { className: 'atlas-copy-note', role: 'alert' }, t.copyFailed) : null,
              planCancelError ? h('div', { className: 'atlas-copy-note', role: 'alert' }, `${t.planCancelFailed} ${planCancelError}`) : null,
            ) : null,
            h('div', { className: 'atlas-section' },
              h('div', { className: 'atlas-section-head' },
                h('span', { className: 'atlas-section-title' }, t.lanes),
                h('span', { className: 'atlas-section-meta' }, lanes.length ? laneCount : t.noLanes),
              ),
              lanes.length ? h('ul', { className: 'atlas-list' }, lanes.map(lane => h('li', { key: lane.id, className: 'atlas-item', 'data-status': lane.status },
                h('span', { className: 'atlas-item-glyph', 'aria-hidden': 'true' }, h('span', { className: 'atlas-item-dot' })),
                h('span', { className: 'atlas-item-name', title: lane.id }, lane.id),
                h('span', { className: 'atlas-item-meta' }, laneSub(lane)),
              ))) : null,
            ),
            h(WorkflowRail, { t, run, organization }),
            h('div', { className: 'atlas-foot' },
              h('span', { className: 'atlas-meta', 'data-offline': error ? 'true' : undefined },
                h('span', { className: 'atlas-sync-dot', 'aria-hidden': 'true' }), h('span', null, syncText)),
              h('span', { className: 'atlas-meta', title: t.agentUsageTitle, 'data-agents-used': agents.used ?? 0, 'data-agents-running': agents.running ?? 0 }, agentUsage),
              h('span', { className: 'atlas-foot-spacer' }),
              onArchive ? h('button', {
                type: 'button', className: 'atlas-btn', 'data-danger': 'true', 'data-action': 'archive',
                disabled: archiving === true, onClick: onArchive,
              }, archiving ? t.archivingRun : t.archiveRun) : null,
              h(SettingsButton, { t, onOpenSettings }),
              h(RefreshButton, { t, refreshing, onRefresh }),
            ),
            archiveError ? h('div', { className: 'atlas-error-note', role: 'alert' }, `${t.archiveFailed} ${archiveError}`) : null,
            error ? h('div', { className: 'atlas-error-note', role: 'status' }, `${t.offline}. ${t.errorRetry}`) : null,
          ) : null,
        ),
      );
    }

    function EmployeeEditor({ initial, editing, routeOnly = false, organization, t, onCancel, onSave, saving, error }) {
      const [draft, setDraft] = useState(() => ({ id: initial?.id ?? '', name: initial?.name ?? '', description: initial?.description ?? '', instructions: initial?.instructions ?? '', skills: [...(initial?.skills ?? [])], route: { provider: initial?.route?.provider ?? '', model: initial?.route?.model ?? '', effort: initial?.route?.effort ?? '' } }));
      const installed = organization?.installedSkills ?? [];
      const selectable = installed.filter(skill => skill.modelInvocable !== false);
      const names = [...new Set([...selectable.map(s => s.name), ...draft.skills])];
      // Advisory hints only: suggested names never enter draft.skills unless the user ticks an installed checkbox.
      const advisory = initial?.recommendedSkills ?? [];
      const byName = new Map(installed.map(s => [s.name, s]));
      const modelCatalog = organization?.modelCatalog ?? { available: false, groups: [] };
      const groups = modelCatalog.groups ?? [];
      const local = organization?.localContext ?? {};
      const modelCount = groups.reduce((sum, group) => sum + (group.models?.length ?? 0), 0);
      const defaultSelection = modelCatalog.default;
      const defaultModelText = defaultSelection ? `${defaultSelection.provider} / ${defaultSelection.model}${defaultSelection.reasoningEffort ? ` / ${defaultSelection.reasoningEffort}` : ''}` : t.none;
      const summary = t.localAuto.replace('{skills}', String(installed.length)).replace('{usableSkills}', String(selectable.length)).replace('{providers}', String(groups.length)).replace('{models}', String(modelCount)).replace('{defaultModel}', defaultModelText);
      const localRuntime = t.localRuntime.replace('{platform}', String(local.platform ?? '—')).replace('{architecture}', String(local.architecture ?? '—')).replace('{nodeVersion}', String(local.nodeVersion ?? '—')).replace('{workspaces}', String(local.workspaces?.length ?? 0));
      const set = (key, value) => setDraft(prev => ({ ...prev, [key]: value }));
      const toggle = name => setDraft(prev => ({ ...prev, skills: prev.skills.includes(name) ? prev.skills.filter(s => s !== name) : [...prev.skills, name] }));
      const setRoute = (key, value) => setDraft(prev => ({ ...prev, route: { ...prev.route, [key]: value } }));
      const chooseProvider = provider => setDraft(prev => ({ ...prev, route: { provider, model: '', effort: '' } }));
      const chooseModel = model => setDraft(prev => {
        const group = groups.find(item => item.id === prev.route.provider);
        const info = group?.models?.find(item => item.id === model);
        const allowed = info?.reasoning?.efforts?.map(item => item.id) ?? [];
        return { ...prev, route: { ...prev.route, model, effort: allowed.includes(prev.route.effort) ? prev.route.effort : '' } };
      });
      const selectedGroup = groups.find(group => group.id === draft.route.provider);
      const selectedModel = selectedGroup?.models?.find(model => model.id === draft.route.model);
      const selectedEfforts = selectedModel?.reasoning?.efforts ?? [];
      const allModels = groups.flatMap(group => (group.models ?? []).map(model => ({
        provider: group.id, model: model.id, value: JSON.stringify([group.id, model.id]),
        label: `${group.name && group.name !== group.id ? `${group.name} (${group.id})` : group.id} / ${model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id}`,
        efforts: model.reasoning?.efforts?.map(effort => effort.id) ?? [],
      })));
      const allModelsValue = allModels.find(item => item.provider === draft.route.provider && item.model === draft.route.model)?.value ?? '';
      const missingModelValue = !allModelsValue && draft.route.provider && draft.route.model ? JSON.stringify([draft.route.provider, draft.route.model]) : '';
      const modelSelectValue = allModelsValue || missingModelValue;
      const chooseAllModel = value => {
        if (!value) { setDraft(prev => ({ ...prev, route: { provider: '', model: '', effort: '' } })); return; }
        const picked = allModels.find(item => item.value === value);
        if (!picked) return;
        setDraft(prev => ({ ...prev, route: { provider: picked.provider, model: picked.model, effort: picked.efforts.includes(prev.route.effort) ? prev.route.effort : '' } }));
      };
      const providerKnown = groups.some(group => group.id === draft.route.provider);
      const modelKnown = selectedGroup?.models?.some(model => model.id === draft.route.model) ?? false;
      const effortKnown = selectedEfforts.some(effort => effort.id === draft.route.effort);
      const valid = /^[a-z0-9][a-z0-9-]{1,63}$/.test(draft.id) && draft.name.trim() && draft.instructions.trim();
      const routeEditor = groups.length ? h('div', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.routeTitle),
        h('div', { className: 'atlas-form-grid atlas-route-fields' },
          h(AtlasSelect, { className: 'atlas-select', value: draft.route.provider, 'aria-label': t.routeProvider, onChange: e => chooseProvider(e.target.value) },
            h('option', { value: '' }, t.inheritModel),
            groups.map(group => h('option', { key: group.id, value: group.id }, `${group.name}${group.name !== group.id ? ` (${group.id})` : ''}`)),
            draft.route.provider && !providerKnown ? h('option', { value: draft.route.provider }, `${draft.route.provider} · ${t.unavailableRoute}`) : null,
          ),
          h(AtlasSelect, { className: 'atlas-select', value: draft.route.model, 'aria-label': t.routeModel, disabled: !draft.route.provider, onChange: e => chooseModel(e.target.value) },
            h('option', { value: '' }, selectedGroup ? t.selectModel : draft.route.provider ? t.modelCatalogEmpty : t.selectProvider),
            (selectedGroup?.models ?? []).map(model => h('option', { key: model.id, value: model.id }, model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id)),
            draft.route.model && !modelKnown ? h('option', { value: draft.route.model }, `${draft.route.model} · ${t.unavailableRoute}`) : null,
          ),
          h(AtlasSelect, { className: 'atlas-select', value: draft.route.effort, 'aria-label': t.routeEffort, disabled: !draft.route.model || !selectedEfforts.length, onChange: e => setRoute('effort', e.target.value) },
            h('option', { value: '' }, t.selectEffort),
            selectedEfforts.map(effort => h('option', { key: effort.id, value: effort.id, title: effort.description ?? '' }, effort.name && effort.name !== effort.id ? `${effort.name} (${effort.id})` : effort.id)),
            draft.route.effort && !effortKnown ? h('option', { value: draft.route.effort }, `${draft.route.effort} · ${t.unavailableRoute}`) : null,
          ),
        ),
        defaultSelection ? h('div', { className: 'atlas-form-actions' },
          h('span', { className: 'atlas-settings-hint' }, `${t.modelDefaultLabel}: ${defaultModelText}`),
          h('button', { type: 'button', className: 'atlas-btn', onClick: () => setDraft(prev => ({ ...prev, route: { provider: defaultSelection.provider, model: defaultSelection.model, effort: defaultSelection.reasoningEffort ?? '' } })) }, t.useDefaultModel),
        ) : null,
        modelCatalog.failures?.length ? h('span', { className: 'atlas-settings-hint' }, t.localModelsError.replace('{error}', modelCatalog.failures.map(item => `${item.name ?? item.id}: ${item.message}`).join('; '))) : null,
        h('span', { className: 'atlas-settings-hint' }, t.routeHint),
      ) : h('div', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.routeTitle),
        h('div', { className: 'atlas-form-grid atlas-route-fields' },
          h('input', { className: 'atlas-input', value: draft.route.provider, placeholder: t.routeProvider, 'aria-label': t.routeProvider, onChange: e => setRoute('provider', e.target.value) }),
          h('input', { className: 'atlas-input', value: draft.route.model, placeholder: t.routeModel, 'aria-label': t.routeModel, onChange: e => setRoute('model', e.target.value) }),
          h('input', { className: 'atlas-input', value: draft.route.effort, placeholder: t.routeEffort, 'aria-label': t.routeEffort, onChange: e => setRoute('effort', e.target.value) }),
        ),
        h('span', { className: 'atlas-settings-hint' }, t.modelCatalogEmpty),
        h('span', { className: 'atlas-settings-hint' }, t.routeHint),
      );
      const modelOnlyRouteEditor = groups.length ? h('div', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.routeTitle),
        h('div', { className: 'atlas-field' },
          h('span', { className: 'atlas-field-label' }, t.allModelsLabel),
          h('select', { className: 'atlas-input', value: modelSelectValue, 'aria-label': t.allModelsLabel, onChange: e => chooseAllModel(e.target.value) },
            h('option', { value: '' }, t.inheritModel),
            allModels.map(item => h('option', { key: item.value, value: item.value }, item.label)),
            missingModelValue ? h('option', { value: missingModelValue }, `${draft.route.provider} / ${draft.route.model} · ${t.unavailableRoute}`) : null,
          ),
        ),
        h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.routeEffort),
          h('select', { className: 'atlas-input', value: draft.route.effort, 'aria-label': t.routeEffort, disabled: !draft.route.model || !selectedEfforts.length, onChange: e => setRoute('effort', e.target.value) },
            h('option', { value: '' }, t.selectEffort),
            selectedEfforts.map(effort => h('option', { key: effort.id, value: effort.id, title: effort.description ?? '' }, effort.name && effort.name !== effort.id ? `${effort.name} (${effort.id})` : effort.id)),
            draft.route.effort && !effortKnown ? h('option', { value: draft.route.effort }, `${draft.route.effort} · ${t.unavailableRoute}`) : null,
          ),
        ),
        defaultSelection ? h('div', { className: 'atlas-form-actions' },
          h('span', { className: 'atlas-settings-hint' }, `${t.modelDefaultLabel}: ${defaultModelText}`),
          h('button', { type: 'button', className: 'atlas-btn', onClick: () => setDraft(prev => ({ ...prev, route: { provider: defaultSelection.provider, model: defaultSelection.model, effort: defaultSelection.reasoningEffort ?? '' } })) }, t.useDefaultModel),
        ) : null,
        modelCatalog.failures?.length ? h('span', { className: 'atlas-settings-hint' }, t.localModelsError.replace('{error}', modelCatalog.failures.map(item => `${item.name ?? item.id}: ${item.message}`).join('; '))) : null,
        h('span', { className: 'atlas-settings-hint' }, t.routeHint),
      ) : routeEditor;
      const submit = event => {
        event.preventDefault(); if (!valid || saving) return;
        if (routeOnly) { onSave({ id: draft.id, route: { ...draft.route } }); return; }
        const payload = { ...draft, route: { ...draft.route } };
        if (!payload.route.provider.trim() && !payload.route.model.trim()) delete payload.route;
        onSave(payload);
      };
      if (routeOnly) return h('form', { className: 'atlas-settings-form', onSubmit: submit },
        h('h3', null, t.modelOnlyTitle),
        h('span', { className: 'atlas-settings-hint' }, t.modelOnlyHint),
        modelOnlyRouteEditor,
        error ? h('div', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, error) : null,
        h('div', { className: 'atlas-form-actions' },
          h('button', { type: 'submit', className: 'atlas-btn', 'data-primary': 'true', disabled: !valid || saving }, saving ? t.saving : t.save),
          h('button', { type: 'button', className: 'atlas-btn', onClick: onCancel, disabled: saving }, t.cancel),
        ),
      );
      return h('form', { className: 'atlas-settings-form', onSubmit: submit },
        h('h3', null, editing ? t.editEmployeeTitle : t.newEmployeeTitle),
        h('div', { className: 'atlas-local-read', 'data-local-read': 'true' },
          h('p', { className: 'atlas-settings-hint' }, summary),
          h('p', { className: 'atlas-settings-hint' }, localRuntime),
          local.skills?.error ? h('p', { className: 'atlas-note', 'data-error': 'true', role: 'status' }, t.localSkillsError.replace('{error}', local.skills.error)) : null,
          modelCatalog.error ? h('p', { className: 'atlas-note', 'data-error': 'true', role: 'status' }, t.localModelsError.replace('{error}', modelCatalog.error)) : null,
        ),
        h('div', { className: 'atlas-form-grid' },
          h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.employeeId),
            h('input', { className: 'atlas-input', value: draft.id, disabled: Boolean(editing), required: true, placeholder: 'acme-builder', onChange: e => set('id', e.target.value) }),
            h('span', { className: 'atlas-settings-hint' }, t.idHint),
          ),
          h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.name),
            h('input', { className: 'atlas-input', value: draft.name, required: true, placeholder: 'Acme Builder', onChange: e => set('name', e.target.value) }),
          ),
        ),
        h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.description),
          h('input', { className: 'atlas-input', value: draft.description, placeholder: t.description, onChange: e => set('description', e.target.value) }),
        ),
        h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.instructions),
          h('textarea', { className: 'atlas-textarea', value: draft.instructions, required: true, rows: 7, onChange: e => set('instructions', e.target.value) }),
        ),
        h('div', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, `${t.skills} · ${draft.skills.length}`),
          !names.length ? h('span', { className: 'atlas-settings-hint' }, t.noSkillsFound) : h('div', { className: 'atlas-checkgrid' }, names.map(name => {
            const info = byName.get(name);
            const userOnly = info?.modelInvocable === false;
            return h('label', { key: name, className: 'atlas-check' },
              h('input', { type: 'checkbox', checked: draft.skills.includes(name), disabled: userOnly && !draft.skills.includes(name), onChange: () => toggle(name) }),
              h('span', null, name),
            );
          })),
          advisory.length ? h('div', { className: 'atlas-advisory', 'data-advisory': 'true' },
            h('span', { className: 'atlas-settings-hint' }, t.advisoryLabel),
            h('span', { className: 'atlas-skill-tags' }, advisory.map(name => {
              const available = selectable.some(skill => skill.name === name);
              return h('span', { key: name, className: 'atlas-tag', 'data-missing': available ? undefined : 'true' }, available ? name : `${name} · ${t.recommendedMissing}`);
            })),
          ) : null,
        ),
        routeEditor,
        error ? h('div', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, error) : null,
        h('div', { className: 'atlas-form-actions' },
          h('button', { type: 'submit', className: 'atlas-btn', 'data-primary': 'true', disabled: !valid || saving }, saving ? t.saving : t.save),
          h('button', { type: 'button', className: 'atlas-btn', onClick: onCancel, disabled: saving }, t.cancel),
        ),
      );
    }

    const SEAT_FIELDS = [['planner', 'seatPlanner'], ['lead', 'seatLead'], ['reviewer', 'seatReviewer'], ['frontend', 'seatFrontend'], ['backend', 'seatBackend'], ['module', 'seatModule']];

    function CompanyEditor({ initial, editing, organization, t, onCancel, onSave, saving, error }) {
      const all = organization?.employees ?? [];
      const first = all[0]?.id ?? '';
      const [draft, setDraft] = useState(() => ({ id: initial?.id ?? '', name: initial?.name ?? '', description: initial?.description ?? '', leader: initial?.leader ?? first, employees: [...(initial?.employees ?? (first ? [first] : []))], seats: { ...(initial?.seats ?? {}) }, budget: { maxAgents: initial?.budget?.maxAgents ?? '', maxWorkers: initial?.budget?.maxWorkers ?? '' } }));
      const memberIds = draft.employees;
      const set = (key, value) => setDraft(prev => ({ ...prev, [key]: value }));
      const toggleMember = id => setDraft(prev => {
        const checked = prev.employees.includes(id);
        const members = checked ? prev.employees.filter(x => x !== id) : [...prev.employees, id];
        const seats = { ...prev.seats };
        for (const key of Object.keys(seats)) if (!members.includes(seats[key])) delete seats[key];
        return { ...prev, employees: members, seats, leader: members.includes(prev.leader) ? prev.leader : (members[0] ?? '') };
      });
      const setSeat = (key, value) => setDraft(prev => {
        const seats = { ...prev.seats };
        if (value) seats[key] = value; else delete seats[key];
        return { ...prev, seats };
      });
      const setBudget = (key, value) => setDraft(prev => ({ ...prev, budget: { ...prev.budget, [key]: value } }));
      const valid = /^[a-z0-9][a-z0-9-]{1,63}$/.test(draft.id) && draft.name.trim() && draft.leader && draft.employees.includes(draft.leader);
      const submit = event => {
        event.preventDefault(); if (!valid || saving) return;
        const payload = { ...draft, budget: { ...draft.budget } };
        if (payload.budget.maxAgents === '') delete payload.budget.maxAgents;
        if (payload.budget.maxWorkers === '') delete payload.budget.maxWorkers;
        if (!Object.keys(payload.budget).length) delete payload.budget;
        onSave(payload);
      };
      return h('form', { className: 'atlas-settings-form', onSubmit: submit },
        h('h3', null, editing ? t.editCompanyTitle : t.newCompanyTitle),
        h('div', { className: 'atlas-form-grid' },
          h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.companyId),
            h('input', { className: 'atlas-input', value: draft.id, disabled: Boolean(editing), required: true, placeholder: 'acme-team', onChange: e => set('id', e.target.value) }),
            h('span', { className: 'atlas-settings-hint' }, t.idHint),
          ),
          h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.name),
            h('input', { className: 'atlas-input', value: draft.name, required: true, placeholder: 'Acme Team', onChange: e => set('name', e.target.value) }),
          ),
        ),
        h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.description),
          h('input', { className: 'atlas-input', value: draft.description, onChange: e => set('description', e.target.value) }),
        ),
        h('div', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, `${t.members} · ${memberIds.length}`),
          h('div', { className: 'atlas-checkgrid' }, all.map(employee => h('label', { key: employee.id, className: 'atlas-check' },
            h('input', { type: 'checkbox', checked: memberIds.includes(employee.id), onChange: () => toggleMember(employee.id) }),
            h('span', null, employee.name, ' ', h('span', { className: 'atlas-settings-hint' }, employee.id)),
          ))),
        ),
        h('div', { className: 'atlas-form-grid' },
          h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.teamLeaderDefault),
            memberIds.length ? h(AtlasSelect, { className: 'atlas-select', value: draft.leader, onChange: e => set('leader', e.target.value) }, memberIds.map(id => h('option', { key: id, value: id }, all.find(e => e.id === id)?.name ?? id))) : h('span', { className: 'atlas-settings-hint' }, t.selectMember),
          ),
          SEAT_FIELDS.map(([key, label]) => h('label', { key, className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t[label]),
            h(AtlasSelect, { className: 'atlas-select', value: draft.seats[key] ?? '', onChange: e => setSeat(key, e.target.value) },
              h('option', { value: '' }, t.defaultSeat),
              memberIds.map(id => h('option', { key: id, value: id }, all.find(e => e.id === id)?.name ?? id)),
            ),
          )),
        ),
        h('div', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.budgetTitle),
          h('div', { className: 'atlas-form-grid' },
            h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.maxAgents),
              h('input', { className: 'atlas-input', type: 'number', min: 1, max: 100, value: draft.budget.maxAgents, placeholder: '16', onChange: e => setBudget('maxAgents', e.target.value) }),
            ),
            h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.maxWorkers),
              h('input', { className: 'atlas-input', type: 'number', min: 1, max: 100, value: draft.budget.maxWorkers, placeholder: '6', onChange: e => setBudget('maxWorkers', e.target.value) }),
            ),
          ),
          h('span', { className: 'atlas-settings-hint' }, t.budgetHint),
        ),
        error ? h('div', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, error) : null,
        h('div', { className: 'atlas-form-actions' },
          h('button', { type: 'submit', className: 'atlas-btn', 'data-primary': 'true', disabled: !valid || saving }, saving ? t.saving : t.save),
          h('button', { type: 'button', className: 'atlas-btn', onClick: onCancel, disabled: saving }, t.cancel),
        ),
      );
    }

    function RunHistory({ history, t, lang, organization }) {
      if (!history?.length) return h('p', { className: 'atlas-settings-empty' }, t.noRuns);
      const employees = organization?.employees ?? [];
      const employeeName = id => id ? (employees.find(e => e.id === id)?.name ?? id) : '—';
      const stages = COPY[lang].stages;
      const fmt = iso => { try { return new Date(iso).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return iso ?? ''; } };
      const skillText = list => list?.length ? list.join(' · ') : t.noSkillsPicked;
      const routeText = route => route ? `${route.provider} / ${route.model}${route.effort ? ` / ${route.effort}` : ''}` : t.inheritedModel;
      return h('div', { className: 'atlas-entity-list', 'data-history': 'true' }, history.map(run => {
        const confirmed = run.staffing?.assignments ? Object.entries(run.staffing.assignments) : [];
        const actual = run.assignments ?? [];
        return h('details', { key: run.id, className: 'atlas-entity atlas-audit-run', 'data-run': run.id },
          h('summary', null,
            h('span', { className: 'atlas-entity-name' }, run.title),
            h('span', { className: 'atlas-id' }, run.id),
            h('span', { className: 'atlas-badge' }, stages[run.stage] ?? run.stage),
            run.staffingIssues?.length ? h('span', { className: 'atlas-badge', 'data-source': 'custom', title: run.staffingIssues.join('\n') }, `${t.auditIssue} · ${run.staffingIssues.length}`) : null,
            h('span', { className: 'atlas-audit-when' }, fmt(run.updatedAt)),
          ),
          h('div', { className: 'atlas-audit-body' },
            h('p', { className: 'atlas-entity-meta' }, `${t.company}: ${run.company?.name ?? t.noCompanyLabel} · ${t.leader}: ${run.leader?.name ?? '—'} · r${run.revision} · ${run.agents.used}/${run.agents.limit} ${t.runAgents} · ${t.maxWorkersLabel} ${run.agents.maxWorkers}`),
            run.staffingIssues?.length ? h('ul', { className: 'atlas-audit-issues', role: 'alert' }, run.staffingIssues.map((issue, i) => h('li', { key: i }, issue))) : null,
            h('div', { className: 'atlas-audit-grid' },
              h('section', { className: 'atlas-audit-section', 'data-audit': 'confirmed' },
                h('h4', { className: 'atlas-audit-title' }, t.confirmedStaffing),
                confirmed.length ? confirmed.map(([laneId, a]) => h('div', { key: laneId, className: 'atlas-audit-item' },
                  h('strong', null, laneId),
                  h('span', null, `${t.plannerLabel}: ${employeeName(a.plannerEmployeeId ?? a.employeeId)} · ${t.skills}: ${skillText(a.plannerSkills ?? a.skills)}`),
                  h('span', null, `${t.workerLabel}: ${employeeName(a.workerEmployeeId ?? a.employeeId)} · ${t.skills}: ${skillText(a.workerSkills ?? a.skills)}`),
                  h('span', null, `${t.reviewerLabel}: ${employeeName(a.reviewerEmployeeId)} · ${t.skills}: ${skillText(a.reviewerSkills)}`),
                )) : h('p', { className: 'atlas-audit-sub' }, t.noConfirmedStaffing),
              ),
              h('section', { className: 'atlas-audit-section', 'data-audit': 'actual' },
                h('h4', { className: 'atlas-audit-title' }, t.actualChildren),
                actual.length ? actual.map(child => h('div', { key: child.childId, className: 'atlas-audit-item' },
                  h('strong', null, `${child.kind}${child.laneId ? ` · ${child.laneId}` : ''} → ${employeeName(child.employee)}`),
                  h('span', { className: 'atlas-audit-sub' }, `${t.skills}: ${skillText(child.skills)}`),
                  h('span', { className: 'atlas-audit-sub' }, `${t.routeLabel}: ${routeText(child.route)} · ${child.stopReason ?? t.running}${child.reportDelivered ? ` · ${t.reportDelivered}` : ''}`),
                )) : h('p', { className: 'atlas-audit-sub' }, t.noActualChildren),
              ),
            ),
            h('section', { className: 'atlas-audit-section', 'data-audit': 'decisions' },
              h('h4', { className: 'atlas-audit-title' }, t.approvals),
              run.approvals?.length ? run.approvals.map((item, i) => h('div', { key: i, className: 'atlas-audit-item' },
                h('span', null, `${item.kind ?? 'decision'}${item.version ? ` v${item.version}` : ''} · ${item.outcome ?? item.actor ?? 'human'}${item.messageSeq ? ` · msg#${item.messageSeq}` : ''} · ${fmt(item.at)}`),
              )) : h('p', { className: 'atlas-audit-sub' }, t.noApprovals),
            ),
          ),
        );
      }));
    }

    function SettingsPage(props) {
      const ctx = props.ctx;
      const lang = useLocale(ctx);
      const t = SETTINGS_COPY[lang];
      const alive = useRef(true);
      const [data, setData] = useState(null);
      const [loadError, setLoadError] = useState(null);
      const [notice, setNotice] = useState(null);
      const [tab, setTab] = useState('companies');
      const [editor, setEditor] = useState(null);
      const [saving, setSaving] = useState(false);
      const [editorError, setEditorError] = useState(null);
      const [history, setHistory] = useState([]);
      const [importOpen, setImportOpen] = useState(false);
      const [importText, setImportText] = useState('');
      const [importMode, setImportMode] = useState('merge');
      const [importing, setImporting] = useState(false);
      const [importError, setImportError] = useState(null);
      useEffect(() => () => { alive.current = false; }, []);
      const load = useCallback(async () => {
        setLoadError(null);
        try {
          const [orgRes, historyRes] = await Promise.all([
            fetch('/workflow-atlas/organization', { cache: 'no-store' }),
            fetch('/workflow-atlas/history?limit=50', { cache: 'no-store' }),
          ]);
          if (!orgRes.ok) throw new Error(`HTTP ${orgRes.status}`);
          if (!historyRes.ok) throw new Error(`HTTP ${historyRes.status}`);
          const [payload, historyPayload] = await Promise.all([orgRes.json(), historyRes.json()]);
          if (alive.current) { setData(payload); setHistory(Array.isArray(historyPayload.runs) ? historyPayload.runs : []); }
        } catch (e) { if (alive.current) setLoadError(e?.message ?? String(e)); }
      }, []);
      useEffect(() => { load(); }, [load]);
      const merge = payload => setData(prev => ({ ...(prev ?? {}), companies: payload.companies ?? prev?.companies ?? [], employees: payload.employees ?? prev?.employees ?? [], installedSkills: payload.installedSkills ?? prev?.installedSkills ?? [], modelCatalog: payload.modelCatalog ?? prev?.modelCatalog, localContext: payload.localContext ?? prev?.localContext, backupAvailable: payload.backupAvailable ?? prev?.backupAvailable ?? false }));
      const open = (kind, mode, original) => {
        setEditorError(null); setNotice(null);
        if (mode === 'duplicate') {
          const copy = { ...original, id: `${original.id}-copy`, name: `${original.name} copy` };
          if (kind === 'employee') delete copy.source; else delete copy.source;
          setEditor({ kind, mode: 'new', original: copy });
        } else setEditor({ kind, mode, original: original ?? null });
      };
      const saveEmployee = async draft => {
        setSaving(true); setEditorError(null);
        try {
          const res = await postJson('/workflow-atlas/employee', { employee: draft });
          if (!alive.current) return;
          merge(res); setEditor(null); setNotice(t.saved);
        } catch (e) { if (alive.current) setEditorError(e?.message ?? String(e)); }
        finally { if (alive.current) setSaving(false); }
      };
      const saveCompany = async draft => {
        setSaving(true); setEditorError(null);
        try {
          const res = await postJson('/workflow-atlas/company', { company: draft });
          if (!alive.current) return;
          merge(res); setEditor(null); setNotice(t.saved);
        } catch (e) { if (alive.current) setEditorError(e?.message ?? String(e)); }
        finally { if (alive.current) setSaving(false); }
      };
      const remove = async (kind, item) => {
        const ask = kind === 'company' ? t.confirmCompany.replace('{name}', item.name) : t.confirmEmployee.replace('{name}', item.name);
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(ask)) return;
        setNotice(null); setEditorError(null);
        try {
          const res = await postJson(`/workflow-atlas/${kind}/delete`, { id: item.id });
          if (alive.current) { merge(res); setNotice(t.saved); }
        } catch (e) { if (alive.current) setEditorError(e?.message ?? String(e)); }
      };
      const doExport = async () => {
        setNotice(null); setEditorError(null);
        try {
          const res = await fetch('/workflow-atlas/organization/export', { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const payload = await res.json();
          if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined') {
            const href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = href; link.download = `workflow-atlas-organization-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(link); link.click(); link.remove();
            if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(href);
          }
          if (alive.current) setNotice(t.exported);
        } catch (e) { if (alive.current) setEditorError(e?.message ?? String(e)); }
      };
      const doImport = async () => {
        if (importing) return;
        setImportError(null); setNotice(null);
        let payload;
        try { payload = JSON.parse(importText); } catch { setImportError(t.importInvalid); return; }
        setImporting(true);
        try {
          const res = await postJson('/workflow-atlas/organization/import', { payload, mode: importMode });
          if (!alive.current) return;
          merge(res); setImportOpen(false); setImportText(''); setEditor(null);
          setNotice(t.importDone.replace('{employees}', String(res.summary.employees)).replace('{companies}', String(res.summary.companies)));
        } catch (e) { if (alive.current) setImportError(e?.message ?? String(e)); }
        finally { if (alive.current) setImporting(false); }
      };
      if (!data) return h('div', { className: 'atlas-settings' }, h('style', null, STYLE), h('p', { className: 'atlas-settings-desc' }, loadError ? `${t.loading} ${loadError}` : t.loading));
      const companies = data.companies ?? [];
      const employees = data.employees ?? [];
      const employeeName = id => employees.find(e => e.id === id)?.name ?? id;
      const sourceLabel = source => source === 'custom' ? t.custom : t.builtin;
      const header = h('div', { className: 'atlas-settings-head' },
        h('div', null, h('h2', { className: 'atlas-settings-title' }, t.title), h('p', { className: 'atlas-settings-desc' }, t.desc)),
        h('div', { className: 'atlas-settings-actions' },
          h('button', { type: 'button', className: 'atlas-btn', onClick: () => { setEditor(null); setEditorError(null); load(); } }, t.refresh),
          h('button', { type: 'button', className: 'atlas-btn', onClick: doExport }, t.export),
          h('button', { type: 'button', className: 'atlas-btn', onClick: () => { setImportOpen(v => !v); setImportError(null); setNotice(null); } }, t.imported),
          tab === 'history' ? null : h('button', { type: 'button', className: 'atlas-btn', 'data-primary': 'true', onClick: () => open(tab === 'companies' ? 'company' : 'employee', 'new') }, tab === 'companies' ? t.newCompany : t.newEmployee),
        ),
      );
      const tabs = h('div', { className: 'atlas-tabs', role: 'tablist' }, [['companies', `${t.companies} · ${companies.length}`], ['employees', `${t.employees} · ${employees.length}`], ['history', `${t.history} · ${history.length}`]].map(([key, label]) => h('button', {
        key, type: 'button', role: 'tab', className: 'atlas-tab', 'aria-selected': tab === key ? 'true' : 'false', onClick: () => { setTab(key); setEditor(null); setEditorError(null); setNotice(null); },
      }, label)));
      const importPanel = importOpen ? h('div', { className: 'atlas-settings-form atlas-import' },
        h('h3', null, t.importTitle),
        h('p', { className: 'atlas-settings-hint' }, t.importHint),
        h('textarea', { className: 'atlas-textarea', value: importText, 'aria-label': t.importTitle, placeholder: '{ "format": "workflow-atlas-organization", "version": 1, "employees": [], "companies": [] }', onChange: e => { setImportText(e.target.value); setImportError(null); } }),
        h('div', { className: 'atlas-form-actions' },
          h('label', { className: 'atlas-field' }, h('span', { className: 'atlas-field-label' }, t.importMode),
            h(AtlasSelect, { className: 'atlas-select', value: importMode, onChange: e => setImportMode(e.target.value) }, h('option', { value: 'merge' }, t.merge), h('option', { value: 'replace' }, t.replace)),
          ),
          h('span', { className: 'atlas-settings-hint' }, data.backupAvailable ? t.backupAvailable : t.noBackup),
        ),
        importError ? h('div', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, importError) : null,
        h('div', { className: 'atlas-form-actions' },
          h('button', { type: 'button', className: 'atlas-btn', 'data-primary': 'true', disabled: importing, onClick: doImport }, importing ? t.importing : t.importConfirm),
          h('button', { type: 'button', className: 'atlas-btn', disabled: importing, onClick: () => { setImportOpen(false); setImportError(null); } }, t.close),
        ),
      ) : null;
      const editorView = editor && !(editor.kind === 'employee' && editor.mode === 'model') ? (editor.kind === 'employee'
        ? h(EmployeeEditor, { key: `employee-${editor.mode}-${editor.original?.id ?? 'new'}`, initial: editor.original, editing: editor.mode === 'edit', routeOnly: editor.mode === 'model', organization: data, t, onCancel: () => { setEditor(null); setEditorError(null); }, onSave: saveEmployee, saving, error: editorError })
        : h(CompanyEditor, { key: `company-${editor.mode}-${editor.original?.id ?? 'new'}`, initial: editor.original, editing: editor.mode === 'edit', organization: data, t, onCancel: () => { setEditor(null); setEditorError(null); }, onSave: saveCompany, saving, error: editorError })) : null;
      const companyCards = companies.map(company => {
        const custom = company.source === 'custom';
        const seats = SEAT_FIELDS.map(([key, label]) => company.seats?.[key] ? `${t[label]}→${employeeName(company.seats[key])}` : null).filter(Boolean).join(' · ');
        return h('article', { className: 'atlas-entity', key: company.id, 'data-entity': 'company', 'data-id': company.id, 'data-source': company.source },
          h('div', { className: 'atlas-entity-head' }, h('span', { className: 'atlas-entity-name' }, company.name), h('span', { className: 'atlas-id' }, company.id), h('span', { className: 'atlas-badge', 'data-source': company.source }, sourceLabel(company.source))),
          company.description ? h('p', { className: 'atlas-entity-desc' }, company.description) : null,
          h('p', { className: 'atlas-entity-meta' }, `${t.teamLeaderDefault} → ${employeeName(company.leader)} · ${t.members} ${company.employees.length}`),
          h('p', { className: 'atlas-entity-meta' }, h('span', { className: 'atlas-skill-tags' }, company.employees.map(id => h('span', { key: id, className: 'atlas-tag' }, employeeName(id))))),
          seats ? h('p', { className: 'atlas-entity-meta' }, `${t.seats} · ${seats}`) : null,
          company.budget ? h('p', { className: 'atlas-entity-meta' }, `${t.budgetTitle} · ${t.maxAgents} ${company.budget.maxAgents ?? '—'} · ${t.maxWorkers} ${company.budget.maxWorkers ?? '—'}`) : null,
          h('div', { className: 'atlas-entity-actions' },
            custom ? h('button', { type: 'button', className: 'atlas-btn', onClick: () => open('company', 'edit', company) }, t.edit) : null,
            h('button', { type: 'button', className: 'atlas-btn', onClick: () => open('company', 'duplicate', company) }, t.duplicate),
            custom ? h('button', { type: 'button', className: 'atlas-btn', 'data-danger': 'true', onClick: () => remove('company', company) }, t.delete) : null,
            custom ? null : h('span', { className: 'atlas-settings-hint' }, t.readOnly),
          ),
        );
      });
      const selectableNames = new Set((data.installedSkills ?? []).filter(skill => skill.modelInvocable !== false).map(skill => skill.name));
      const employeeCards = employees.map(employee => {
        const custom = employee.source === 'custom';
        const inlineModelEditor = editor?.kind === 'employee' && editor.mode === 'model' && editor.original?.id === employee.id
          ? h('div', { className: 'atlas-inline-editor' }, h(EmployeeEditor, { key: `employee-model-${employee.id}`, initial: editor.original, editing: false, routeOnly: true, organization: data, t, onCancel: () => { setEditor(null); setEditorError(null); }, onSave: saveEmployee, saving, error: editorError }))
          : null;
        return h('article', { className: 'atlas-entity', key: employee.id, 'data-entity': 'employee', 'data-id': employee.id, 'data-source': employee.source },
          h('div', { className: 'atlas-entity-head' }, h('span', { className: 'atlas-entity-name' }, employee.name), h('span', { className: 'atlas-id' }, employee.id), h('span', { className: 'atlas-badge', 'data-source': employee.source }, sourceLabel(employee.source))),
          employee.description ? h('p', { className: 'atlas-entity-desc' }, employee.description) : null,
          employee.skills?.length ? h('div', { className: 'atlas-skill-tags' }, employee.skills.map(name => h('span', { key: name, className: 'atlas-tag' }, name)))
            : employee.recommendedSkills?.length ? h('div', { className: 'atlas-advisory', 'data-advisory': 'true' },
              h('span', { className: 'atlas-settings-hint' }, t.advisoryLabel),
              h('div', { className: 'atlas-skill-tags' }, employee.recommendedSkills.map(name => h('span', { key: name, className: 'atlas-tag', 'data-missing': selectableNames.has(name) ? undefined : 'true' }, selectableNames.has(name) ? name : `${name} · ${t.recommendedMissing}`))),
            ) : h('p', { className: 'atlas-entity-meta' }, t.noSkills),
          employee.route ? h('p', { className: 'atlas-entity-meta' }, `${t.routeTitle} · ${employee.route.provider} / ${employee.route.model}${employee.route.effort ? ` / ${employee.route.effort}` : ''}`) : null,
          h('div', { className: 'atlas-entity-actions' },
            h('button', { type: 'button', className: 'atlas-btn', 'data-action': 'change-model', onClick: () => open('employee', 'model', employee) }, t.changeModel),
            custom ? h('button', { type: 'button', className: 'atlas-btn', onClick: () => open('employee', 'edit', employee) }, t.edit) : null,
            h('button', { type: 'button', className: 'atlas-btn', onClick: () => open('employee', 'duplicate', employee) }, t.duplicate),
            custom ? h('button', { type: 'button', className: 'atlas-btn', 'data-danger': 'true', onClick: () => remove('employee', employee) }, t.delete) : null,
            custom ? null : h('span', { className: 'atlas-settings-hint' }, t.readOnly),
          ),
          inlineModelEditor,
        );
      });
      const list = tab === 'companies' ? (companyCards.length ? companyCards : h('p', { className: 'atlas-settings-empty' }, t.noCompanies)) : tab === 'employees' ? (employeeCards.length ? employeeCards : h('p', { className: 'atlas-settings-empty' }, t.noEmployees)) : h(RunHistory, { history, t, lang, organization: data });
      return h('div', { className: 'atlas-settings', 'data-atlas-settings': 'true' },
        h('style', null, STYLE), header, tabs,
        loadError ? h('p', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, loadError) : null,
        notice ? h('p', { className: 'atlas-notice', role: 'status' }, notice) : null,
        importPanel,
        editorView,
        editorError && !editor ? h('p', { className: 'atlas-note', 'data-error': 'true', role: 'alert' }, editorError) : null,
        h('div', { className: 'atlas-entity-list', role: 'tabpanel', 'aria-label': tab === 'companies' ? t.companies : tab === 'employees' ? t.employees : t.history }, list),
      );
    }

    const floatingSelect = {
      menu: null,
      listeners: new Set(),
      set(menu) { this.menu = menu; for (const listener of [...this.listeners]) listener(); },
      close() { if (!this.menu) return; this.menu = null; for (const listener of [...this.listeners]) listener(); },
      subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); },
    };
    let selectOwnerSequence = 0;

    function useFloatingSelectMenu() {
      const [menu, setMenu] = useState(floatingSelect.menu);
      useEffect(() => floatingSelect.subscribe(() => setMenu(floatingSelect.menu)), []);
      return menu;
    }

    function optionText(node) {
      if (node === null || node === undefined || node === false) return '';
      if (Array.isArray(node)) return node.map(optionText).join('');
      if (typeof node === 'string' || typeof node === 'number') return String(node);
      return optionText(node.props?.children);
    }

    function collectOptions(children, out = []) {
      if (Array.isArray(children)) { for (const child of children) collectOptions(child, out); return out; }
      if (!children) return out;
      if (children.type === 'option') {
        out.push({ key: String(out.length), value: String(children.props?.value ?? ''), label: optionText(children.props?.children), disabled: children.props?.disabled === true });
        return out;
      }
      if (children.props?.children) collectOptions(children.props.children, out);
      return out;
    }

    function AtlasSelect({ value, onChange, disabled, children, className = 'atlas-select', 'aria-label': ariaLabel, title }) {
      const options = collectOptions(children);
      const currentValue = value === undefined || value === null ? '' : String(value);
      const selected = options.find(option => option.value === currentValue) ?? options.find(option => !option.disabled) ?? options[0];
      const ownerRef = useRef(null);
      if (ownerRef.current === null) ownerRef.current = `atlas-select-${++selectOwnerSequence}`;
      const menu = useFloatingSelectMenu();
      const open = menu?.owner === ownerRef.current;
      const triggerRef = useRef(null);
      const toggle = () => {
        if (disabled) return;
        if (open) { floatingSelect.close(); return; }
        const trigger = triggerRef.current;
        const rect = trigger?.getBoundingClientRect?.();
        if (!rect || typeof window === 'undefined') return;
        const viewportWidth = window.innerWidth || 1024;
        const viewportHeight = window.innerHeight || 768;
        const width = Math.min(Math.max(rect.width, 220), viewportWidth - 16);
        const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8));
        const below = viewportHeight - rect.bottom - 12;
        const above = rect.top - 12;
        const placeAbove = below < 140 && above > below;
        const maxHeight = Math.max(120, Math.min(300, placeAbove ? above : below));
        const style = {
          position: 'fixed', left: `${Math.round(left)}px`, width: `${Math.round(width)}px`, maxHeight: `${Math.round(maxHeight)}px`,
          ...(placeAbove ? { bottom: `${Math.max(8, Math.round(viewportHeight - rect.top + 4))}px` } : { top: `${Math.round(rect.bottom + 4)}px` }),
        };
        floatingSelect.set({
          owner: ownerRef.current, options, value: currentValue, style, ariaLabel,
          onSelect(next) { if (typeof onChange === 'function' && next !== currentValue) onChange({ target: { value: next } }); },
        });
      };
      return h('button', {
        ref: triggerRef, type: 'button', className: `${className} atlas-select-trigger`, value: currentValue,
        disabled: disabled === true, title, 'data-atlas-select-trigger': 'true',
        'aria-label': ariaLabel, 'aria-haspopup': 'listbox', 'aria-expanded': open ? 'true' : 'false',
        onClick: toggle, onChange: event => { const next = event?.target?.value; if (next !== undefined && typeof onChange === 'function') onChange({ target: { value: next } }); },
        onKeyDown: event => { if (event.key === 'ArrowDown' && !open) { event.preventDefault?.(); toggle(); } },
      },
        h('span', { className: 'atlas-select-value' }, selected?.label ?? ''),
        h('span', { className: 'atlas-select-caret', 'aria-hidden': 'true' }, icon('chevronDown', 13)),
      );
    }

    function AtlasSelectMenu({ menu }) {
      return h('div', { className: 'atlas-select-menu', role: 'listbox', 'aria-label': menu.ariaLabel, style: menu.style, 'data-atlas-select-menu': 'true' },
        menu.options.map(option => h('button', {
          key: option.key, type: 'button', role: 'option', disabled: option.disabled,
          className: 'atlas-select-option', 'aria-selected': option.value === menu.value ? 'true' : 'false',
          onClick: () => { if (option.disabled) return; const select = menu.onSelect; floatingSelect.close(); select(option.value); },
        },
          h('span', { className: 'atlas-select-option-label' }, option.label),
          option.value === menu.value ? icon('check', 14) : null,
        )),
      );
    }

    const settingsDialog = {
      open: false,
      listeners: new Set(),
      setOpen(next) {
        const value = Boolean(next);
        if (this.open === value) return;
        this.open = value;
        for (const listener of [...this.listeners]) listener();
      },
      subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); },
    };

    function useSettingsDialogOpen() {
      const [open, setOpen] = useState(settingsDialog.open);
      useEffect(() => settingsDialog.subscribe(() => setOpen(settingsDialog.open)), []);
      return open;
    }

    function openSettingsFromShell(ctx) {
      try {
        const entries = ctx.slots?.entries?.('sidebar.settings') ?? [];
        for (const entry of entries) {
          const declaration = entry?.store;
          if (!declaration) continue;
          let instance;
          try { instance = typeof declaration.create === 'function' ? declaration.create() : declaration; } catch { continue; }
          const candidates = [declaration, instance, instance?.actions, declaration.actions, declaration.store, instance?.store];
          for (const candidate of candidates) {
            if (candidate && typeof candidate.openSection === 'function') {
              candidate.openSection('workflow-atlas-settings');
              return true;
            }
          }
        }
      } catch { /* fall back to the Atlas overlay if the shell shape changes */ }
      return false;
    }

    function AtlasSettingsOverlay({ ctx }) {
      const open = useSettingsDialogOpen();
      const selectMenu = useFloatingSelectMenu();
      const lang = useLocale(ctx);
      const t = SETTINGS_COPY[lang];
      useEffect(() => {
        if (!open) return undefined;
        const keydown = event => { if (event.key === 'Escape') settingsDialog.setOpen(false); };
        document.addEventListener('keydown', keydown);
        return () => document.removeEventListener('keydown', keydown);
      }, [open]);
      useEffect(() => {
        if (!selectMenu) return undefined;
        const close = () => floatingSelect.close();
        const onscroll = event => {
          const target = event.target;
          if (target && typeof target.closest === 'function' && target.closest('[data-atlas-select-menu]')) return;
          close();
        };
        const pointerdown = event => {
          const target = event.target;
          if (target && typeof target.closest === 'function' && target.closest('[data-atlas-select-menu],[data-atlas-select-trigger]')) return;
          close();
        };
        const keydown = event => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          close();
        };
        document.addEventListener('pointerdown', pointerdown, true);
        document.addEventListener('scroll', onscroll, true);
        document.addEventListener('keydown', keydown, true);
        window.addEventListener('resize', close);
        return () => {
          document.removeEventListener('pointerdown', pointerdown, true);
          document.removeEventListener('scroll', onscroll, true);
          document.removeEventListener('keydown', keydown, true);
          window.removeEventListener('resize', close);
        };
      }, [selectMenu]);
      if (!open && !selectMenu) return null;
      return h('div', { className: 'atlas-floating-layer', 'data-atlas-floating-layer': 'true' },
        open ? h('div', {
          className: 'atlas-settings-overlay', role: 'presentation',
          onMouseDown: event => { if (event.target === event.currentTarget) settingsDialog.setOpen(false); },
        }, h('div', { className: 'atlas-settings-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t.title },
          h('div', { className: 'atlas-settings-modal-head' },
            h('button', { type: 'button', className: 'atlas-btn', onClick: () => settingsDialog.setOpen(false) }, t.close),
          ),
          h(SettingsPage, { ctx }),
        )) : null,
        selectMenu ? h(AtlasSelectMenu, { menu: selectMenu }) : null,
      );
    }

    function AtlasDock(props) {
      const ctx = props.ctx;
      const sessionId = props.sessionId ?? props.session?.id ?? props.session?.sessionId;
      const lang = useLocale(ctx);
      const t = COPY[lang];
      const [runs, setRuns] = useState([]);
      const [error, setError] = useState(null);
      const [refreshing, setRefreshing] = useState(false);
      const [lastSync, setLastSync] = useState(null);
      const [now, setNow] = useState(() => Date.now());
      const [organization, setOrganization] = useState(null);
      const [organizationError, setOrganizationError] = useState(null);
      const [pendingLeader, setPendingLeader] = useState(null);
      const [leaderDraft, setLeaderDraft] = useState(null);
      const [leaderSaving, setLeaderSaving] = useState(false);
      const [leaderClearing, setLeaderClearing] = useState(false);
      const [leaderNotice, setLeaderNotice] = useState(null);
      const [leaderError, setLeaderError] = useState(null);
      const [staffingSaving, setStaffingSaving] = useState(false);
      const [staffingError, setStaffingError] = useState(null);
      const [planCancelling, setPlanCancelling] = useState(false);
      const [planCancelError, setPlanCancelError] = useState(null);
      const [archivingRunId, setArchivingRunId] = useState(null);
      const [archiveError, setArchiveError] = useState(null);
      const alive = useRef(true);
      const rememberDraft = useCallback((data, previous) => {
        if (previous && data.employees?.some(employee => employee.id === previous.leaderId)) {
          return { companyId: data.companies?.some(company => company.id === previous.companyId) ? previous.companyId : '', leaderId: previous.leaderId };
        }
        const selection = data.leaderSelection ?? data.pendingLeader;
        if (selection) return { companyId: selection.companyId ?? '', leaderId: selection.leaderId };
        const first = data.employees?.find(employee => employee.id === 'tech-lead') ?? data.employees?.[0];
        return first ? { companyId: '', leaderId: first.id } : null;
      }, []);
      const loadOrganization = useCallback(async () => {
        if (!sessionId) return;
        try {
          const res = await fetch(`/workflow-atlas/organization?sessionId=${encodeURIComponent(sessionId)}`, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (!alive.current) return;
          setOrganization(data);
          setPendingLeader(data.leaderSelection ?? data.pendingLeader ?? null);
          setLeaderDraft(previous => rememberDraft(data, previous));
          setOrganizationError(null);
        } catch (e) {
          if (alive.current) setOrganizationError(e?.message ?? String(e));
        }
      }, [sessionId, rememberDraft]);
      const load = useCallback(async (manual = false) => {
        if (!sessionId) return;
        const startedAt = Date.now();
        if (manual) setRefreshing(true);
        try {
          const res = await fetch(`/workflow-atlas/runs?sessionId=${encodeURIComponent(sessionId)}`, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (!alive.current) return;
          setRuns(Array.isArray(data) ? data : []);
          setError(null);
          setLastSync(Date.now());
        } catch (e) {
          if (alive.current) setError(e?.message ?? String(e));
        } finally {
          if (manual) {
            const remaining = MIN_REFRESH_SPIN_MS - (Date.now() - startedAt);
            if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
            if (alive.current) setRefreshing(false);
          }
        }
      }, [sessionId]);
      useEffect(() => {
        alive.current = true;
        if (!sessionId) return undefined;
        load();
        loadOrganization();
        const timer = setInterval(() => { if (!document.hidden) load(); }, 2000);
        return () => { clearInterval(timer); alive.current = false; };
      }, [load, loadOrganization, sessionId]);
      useEffect(() => {
        if (!runs.length) return undefined;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
      }, [runs.length]);
      const chooseLeader = async draft => {
        if (!draft || leaderSaving || leaderClearing) return;
        setLeaderSaving(true); setLeaderError(null); setLeaderNotice(null);
        try {
          const data = await postJson('/workflow-atlas/leader', { sessionId, ...draft });
          if (!alive.current) return;
          const selection = data.leaderSelection ?? data.pendingLeader;
          setPendingLeader(selection);
          setOrganization(prev => prev ? { ...prev, leaderSelection: selection, pendingLeader: selection } : prev);
          setLeaderDraft({ companyId: selection.companyId ?? '', leaderId: selection.leaderId });
        } catch (e) { if (alive.current) setLeaderError(e?.message ?? String(e)); }
        finally { if (alive.current) setLeaderSaving(false); }
      };
      const clearLeader = async () => {
        if (leaderClearing || leaderSaving) return;
        setLeaderClearing(true); setLeaderError(null); setLeaderNotice(null);
        try {
          await postJson('/workflow-atlas/leader/clear', { sessionId });
          if (!alive.current) return;
          setPendingLeader(null);
          setLeaderDraft(null);
          setOrganization(prev => prev ? { ...prev, leaderSelection: null, pendingLeader: null } : prev);
          setLeaderNotice(t.leaderCleared);
        } catch (e) { if (alive.current) setLeaderError(e?.message ?? String(e)); }
        finally { if (alive.current) setLeaderClearing(false); }
      };
      const confirmTeam = async (runId, assignments) => {
        if (staffingSaving) return;
        setStaffingSaving(true); setStaffingError(null);
        try {
          await postJson('/workflow-atlas/staffing', { sessionId, runId, assignments });
          await load(true);
        } catch (e) { if (alive.current) setStaffingError(e?.message ?? String(e)); }
        finally { if (alive.current) setStaffingSaving(false); }
      };
      const cancelPlan = async runId => {
        if (planCancelling) return;
        setPlanCancelling(true); setPlanCancelError(null);
        try {
          await postJson('/workflow-atlas/plan/cancel', {
            sessionId, runId, reason: 'User clicked Cancel plan in the Workflow Atlas dock; the plan was not approved.',
          });
          await load(true);
        } catch (e) { if (alive.current) setPlanCancelError(e?.message ?? String(e)); }
        finally { if (alive.current) setPlanCancelling(false); }
      };
      const archiveRun = async (runId, expectedRevision) => {
        if (archivingRunId) return;
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(t.archiveConfirm)) return;
        setArchivingRunId(runId); setArchiveError(null);
        try {
          await postJson('/workflow-atlas/archive', {
            sessionId, runId, expectedRevision, reason: 'User archived the run from the Workflow Atlas dock.',
          });
          await load(true);
        } catch (e) {
          if (alive.current) setArchiveError({ runId, message: e?.message ?? String(e) });
        }
        finally { if (alive.current) setArchivingRunId(current => current === runId ? null : current); }
      };
      return h('div', { className: 'atlas-root', 'data-atlas-dock': 'true' },
        h('style', null, STYLE),
        runs.length
          ? runs.map(run => h(RunCard, {
            key: run.id, run, lang, t, now, error, lastSync, refreshing,
            onRefresh: () => load(true), onOpenSettings: props.onOpenSettings, inputActions: props.inputActions,
            organization, onConfirmStaffing: confirmTeam, staffingSaving, staffingError,
            onCancelPlan: () => cancelPlan(run.id), planCancelling, planCancelError,
            onArchive: () => archiveRun(run.id, run.revision), archiving: archivingRunId === run.id,
            archiveError: archiveError?.runId === run.id ? archiveError.message : null,
          }))
          : h(IdleCard, {
            lang, t, now, lastSync, error, refreshing, onRefresh: () => { load(true); loadOrganization(); },
            onOpenSettings: props.onOpenSettings,
            organization, organizationError, pendingLeader, leaderDraft, onLeaderDraft: draft => { setLeaderDraft(draft); setLeaderError(null); setLeaderNotice(null); },
            onSelectLeader: chooseLeader, onClearLeader: clearLeader, leaderSaving, leaderClearing, leaderNotice, leaderError,
          }),
      );
    }

    function createAtlasCommands(ctx, { openSettings, isZh }) {
      const text = (zh, en) => isZh() ? zh : en;
      const notify = (sessionId, level, message) => {
        try {
          const scope = ctx.get?.('sessions')?.scope?.(sessionId);
          const input = scope?.get?.('conversation')?.input;
          const channel = input?.for?.(scope);
          if (channel?.notify) { channel.notify(level, message); return; }
        } catch { /* fall back to console only when the session notice channel is gone */ }
        try { console.info(message); } catch { /* ignore */ }
      };
      const fail = (sessionId, error) => notify(sessionId, 'error', text(`Workflow Atlas：${error?.message ?? error}`, `Workflow Atlas: ${error?.message ?? error}`));
      const api = async (path, signal) => {
        const response = await fetch(path, { cache: 'no-store', signal });
        let data = null;
        try { data = await response.json(); } catch { /* non-JSON error body */ }
        if (!response.ok) throw new Error(data?.error ?? `HTTP ${response.status}`);
        return data;
      };
      const action = (spec, fn) => ({
        id: spec.name, label: () => text(spec.zh, spec.en), description: () => text(spec.zhDesc, spec.enDesc),
        run(session) { return Promise.resolve().then(() => fn(session)).catch(error => fail(session.sessionId, error)); },
      });
      const list = [];
      list.push(action({
        name: 'atlas', icon: 'atlas', en: 'Workflow Atlas runs in this conversation', zh: '查看当前对话的 Workflow Atlas 运行',
        enDesc: 'Show every Atlas run, stage, revision and pending staffing gate for this conversation', zhDesc: '查看当前对话的全部 Atlas 运行、阶段、revision 与待确认组队',
      }, async session => {
        const data = await api(`/workflow-atlas/runs?sessionId=${encodeURIComponent(session.sessionId)}`);
        const runs = Array.isArray(data) ? data : [];
        if (!runs.length) return notify(session.sessionId, 'info', text('Workflow Atlas：当前对话还没有运行。先让助手用 workflow_atlas 的 new 开始一次运行。', 'Workflow Atlas: no runs in this conversation yet. Ask the assistant to start one with the workflow_atlas tool ("new").'));
        const lines = runs.slice(0, 12).map(run => `${run.id} · ${run.stage} · rev ${run.revision} · ${run.title}${run.staffing?.status === 'pending' ? text(' · 待确认组队', ' · staffing pending') : ''}`);
        notify(session.sessionId, 'info', [text(`Workflow Atlas · ${runs.length} 个运行`, `Workflow Atlas · ${runs.length} run(s)`), ...lines, runs.length > 12 ? text(`…以及另外 ${runs.length - 12} 个运行`, `…and ${runs.length - 12} more`) : null].filter(Boolean).join('\n'));
      }));
      list.push(action({
        name: 'atlas-settings', icon: 'settings', en: 'Open Workflow Atlas settings', zh: '打开 Workflow Atlas 设置',
        enDesc: 'Manage Companies, Employees, local capabilities, audit history and import/export', zhDesc: '管理公司、员工、本机能力、运行审计与导入导出',
      }, async () => { openSettings(); }));
      list.push(action({
        name: 'atlas-clear-leader', icon: 'user', en: 'Clear the current main leader', zh: '清除当前主负责人',
        enDesc: 'Remove this conversation’s persistent leader selection and its injected role context', zhDesc: '移除当前对话持久保存的主负责人选择及其注入的角色上下文',
      }, async session => {
        const result = await postJson('/workflow-atlas/leader/clear', { sessionId: session.sessionId });
        notify(session.sessionId, 'info', result.cleared
          ? text('Workflow Atlas：当前对话的主负责人选择已清除。', 'Workflow Atlas: the main leader selection for this conversation was cleared.')
          : text('Workflow Atlas：当前对话没有已选主负责人。', 'Workflow Atlas: this conversation has no selected main leader.'));
      }));
      list.push(action({
        name: 'atlas-employees', icon: 'people', en: 'Show Atlas organization overview', zh: '查看 Atlas 公司与员工概览',
        enDesc: 'Read Companies, Employees, custom entries and the pending leader choice', zhDesc: '读取公司、员工、自定义条目以及当前已选主负责人',
      }, async session => {
        const org = await api(`/workflow-atlas/organization?sessionId=${encodeURIComponent(session.sessionId)}`);
        const companies = org.companies ?? [], employees = org.employees ?? [];
        const custom = employees.filter(employee => employee.source === 'custom').length;
        const current = org.leaderSelection ?? org.pendingLeader;
        const pending = current ? ` · ${text('主负责人', 'main leader')} ${current.leaderId}${current.companyId ? ` @ ${current.companyId}` : ` · ${text('无公司预设', 'no company preset')}`}` : '';
        notify(session.sessionId, 'info', text(`Workflow Atlas 组织：${companies.length} 个公司，${employees.length} 名员工（自定义 ${custom}）${pending}。\n公司：${companies.map(company => company.name).join('、') || '无'}`, `Workflow Atlas organization: ${companies.length} companies, ${employees.length} employees (${custom} custom)${pending}.\nCompanies: ${companies.map(company => company.name).join(', ') || 'none'}`));
      }));
      list.push(action({
        name: 'atlas-models', icon: 'models', en: 'Show local model catalog', zh: '查看本机模型目录',
        enDesc: 'Read the DSH default model and every routable Provider, model and reasoning effort', zhDesc: '读取 DSH 默认模型与全部可路由的 Provider、模型和推理强度',
      }, async session => {
        const org = await api('/workflow-atlas/organization');
        const catalog = org.modelCatalog ?? {};
        if (!catalog.available) return notify(session.sessionId, 'error', text(`Workflow Atlas：本机模型目录不可用。${catalog.error ?? ''}`, `Workflow Atlas: local model catalog unavailable. ${catalog.error ?? ''}`));
        const fallback = catalog.default ? `${catalog.default.provider} / ${catalog.default.model}${catalog.default.reasoningEffort ? ` / ${catalog.default.reasoningEffort}` : ''}` : text('未设置', 'unset');
        const groups = (catalog.groups ?? []).map(group => `${group.name}: ${(group.models ?? []).map(model => model.id).join(', ')}`).join('\n');
        notify(session.sessionId, 'info', `${text('Workflow Atlas 本机模型目录', 'Workflow Atlas local model catalog')}\n${text('默认模型', 'Default model')}: ${fallback}\n${groups}`);
      }));
      list.push(action({
        name: 'atlas-skills', icon: 'skills', en: 'Show local Skills catalog', zh: '查看本机 Skills 目录',
        enDesc: 'Read installed Skills from user and known workspaces, with source and usability', zhDesc: '读取用户与已知工作区的已安装 Skills、来源及可调用性',
      }, async session => {
        const org = await api('/workflow-atlas/organization');
        const skills = org.installedSkills ?? [];
        if (!skills.length) return notify(session.sessionId, 'info', text('Workflow Atlas：本机当前没有发现已安装的 Skills。', 'Workflow Atlas: no installed Skills were discovered on this machine.'));
        const usable = skills.filter(skill => skill.modelInvocable !== false).length;
        const lines = skills.slice(0, 24).map(skill => skill.name);
        notify(session.sessionId, 'info', [text(`Workflow Atlas 本机 Skills：共 ${skills.length} 个，${usable} 个可供子代理加载。`, `Workflow Atlas local Skills: ${skills.length} installed, ${usable} available to child agents.`), ...lines, skills.length > 24 ? text(`…以及另外 ${skills.length - 24} 个`, `…and ${skills.length - 24} more`) : null].filter(Boolean).join('\n'));
      }));
      list.push(action({
        name: 'atlas-history', icon: 'history', en: 'Show Atlas run audit history', zh: '查看 Atlas 运行审计历史',
        enDesc: 'Show recent runs, stages, child budgets and any confirmed-vs-actual staffing mismatches', zhDesc: '查看最近运行的阶段、子代理预算，以及确认配置与实际派发之间的审计差异',
      }, async session => {
        const data = await api('/workflow-atlas/history?limit=8');
        const runs = data.runs ?? [];
        if (!runs.length) return notify(session.sessionId, 'info', text('Workflow Atlas：还没有运行审计记录。', 'Workflow Atlas: no run audit history yet.'));
        const lines = runs.map(run => `${run.title} · ${run.stage} · rev ${run.revision} · ${run.agents?.used ?? 0}/${run.agents?.limit ?? 0} A${run.staffingIssues?.length ? text(` · ${run.staffingIssues.length} 个审计差异`, ` · ${run.staffingIssues.length} audit issue(s)`) : ''}`);
        notify(session.sessionId, 'info', [text(`Workflow Atlas 最近运行（总计 ${data.total ?? runs.length}）`, `Workflow Atlas recent runs (${data.total ?? runs.length} total)`), ...lines].join('\n'));
      }));
      return [{
        name: 'atlas',
        label: () => 'Atlas',
        description: () => text('打开 Atlas 命令菜单：运行、公司、负责人、本机能力、审计与设置', 'Open the Atlas command menu: runs, organization, leaders, local capabilities, audit and settings'),
        icon: COMMAND_ICONS.atlas,
        available: () => true,
        ui: {
          kind: 'popupSelect',
          searchLabels: () => ({
            placeholder: text('搜索 Atlas 子命令或主负责人…', 'Search Atlas subcommands or main leaders…'),
            empty: text('没有可用的 Atlas 操作', 'No Atlas actions available'),
            noResults: text('没有匹配的 Atlas 操作', 'No matching Atlas action'),
          }),
          async options(session, signal) {
            const commandGroup = { name: 'atlas-commands', label: text('Atlas 子命令', 'Atlas commands') };
            const options = list.map(item => ({
              id: `command:${item.id}`, label: item.label(), detail: item.description(), group: commandGroup,
            }));
            try {
              const org = await api(`/workflow-atlas/organization?sessionId=${encodeURIComponent(session.sessionId)}`, signal);
              const leaderGroup = { name: 'atlas-leaders', label: text('选择主负责人', 'Choose main leader') };
              const current = org.leaderSelection ?? org.pendingLeader;
              for (const employee of org.employees ?? []) {
                const active = current?.leaderId === employee.id;
                options.push({
                  id: `leader:${employee.id}`, label: employee.name,
                  detail: employee.description || '', badge: active ? text('当前', 'current') : undefined,
                  active, group: leaderGroup,
                });
              }
            } catch { /* subcommands stay usable even if live leader candidates cannot be read */ }
            return options;
          },
          async onSelect(option, session) {
            if (option.id.startsWith('command:')) {
              const command = list.find(item => `command:${item.id}` === option.id);
              if (command) await command.run(session);
              return;
            }
            if (option.id.startsWith('leader:')) {
              try {
                const leaderId = option.id.slice('leader:'.length);
                await postJson('/workflow-atlas/leader', { sessionId: session.sessionId, leaderId });
                notify(session.sessionId, 'info', text(`Workflow Atlas：已将「${option.label}」选为当前对话的主负责人。此次选择未附带 Company 团队预设。`, `Workflow Atlas: ${option.label} is now the chosen main leader for this conversation. No company preset was attached by this selection.`));
              } catch (error) { fail(session.sessionId, error); }
            }
          },
        },
      }];
    }

    return {
      name: 'workflow-atlas-client',
      inject: ['slots'],
      _internals: { AtlasDock, RunCard, IdleCard, WorkflowRail, StaffingPanel, SettingsPage, EmployeeEditor, CompanyEditor, RunHistory, AtlasSettingsOverlay, AtlasSelect, AtlasSelectMenu, floatingSelect, SettingsSectionIcon, RefreshButton, SettingsButton, COMMAND_ICONS, createAtlasCommands, settingsDialog, openSettingsFromShell, ShimmerText, COPY, SETTINGS_COPY, STYLE, actionOf },
      apply(ctx) {
        function openAtlasSettings() {
          if (!openSettingsFromShell(ctx)) settingsDialog.setOpen(true);
        }
        function DockEntry(props) { return h(AtlasDock, { ...props, onOpenSettings: openAtlasSettings }); }
        function OverlayEntry() { return h(AtlasSettingsOverlay, { ctx }); }
        function SettingsEntry(props) { return h(SettingsPage, { ...props, ctx }); }
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: 'workflow-atlas-dock', order: 15,
          inject: (sessionId) => ({ sessionId, ctx }),
        }, DockEntry));
        const isZh = () => {
          try {
            const locale = ctx.get ? ctx.get('locale') : ctx.locale;
            return String(locale?.getSnapshot?.().active ?? 'en').toLowerCase().startsWith('zh');
          } catch { return false; }
        };
        const label = () => isZh() ? 'Workflow Atlas 团队' : 'Workflow Atlas teams';
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'workflow-atlas-settings', order: 55, label,
        }, SettingsEntry));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon', id: 'workflow-atlas-settings',
        }, SettingsSectionIcon));
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'workflow-atlas-settings-overlay', order: 60,
        }, OverlayEntry));
        try {
          const registerWith = commandUi => {
            const disposers = createAtlasCommands(ctx, { openSettings: openAtlasSettings, isZh }).map(command => commandUi.register(command));
            return () => { for (const dispose of disposers) { try { if (typeof dispose === 'function') dispose(); } catch { /* disposer already released */ } } };
          };
          const direct = ctx.get?.('commandUi');
          if (direct?.register) {
            const dispose = registerWith(direct);
            if (typeof ctx.effect === 'function') ctx.effect(() => dispose, 'workflow-atlas:client-commands');
          } else if (typeof ctx.inject === 'function') {
            ctx.inject(['commandUi'], scope => {
              const commandUi = scope.get?.('commandUi') ?? scope.commandUi;
              if (!commandUi?.register) return;
              const dispose = registerWith(commandUi);
              if (typeof scope.effect === 'function') scope.effect(() => dispose, 'workflow-atlas:client-commands');
            });
          }
        } catch (error) { try { console.warn('Workflow Atlas: command registration failed', error); } catch { /* ignore */ } }
      },
    };
  },
});
