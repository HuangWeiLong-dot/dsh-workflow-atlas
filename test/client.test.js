import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

test('bundle manifest exports the client under the package name and registers a slot', () => {
  assert.equal(pkg.name, 'dsh-workflow-atlas');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh.client.platform, 'web');
  const source = readFileSync(join(root, pkg.exports['./client']), 'utf8');
  const calls = [];
  const hooks = { useState: v => [v, () => {}], useEffect: () => {}, useCallback: f => f, useRef: v => ({ current: v }) };
  const React = { createElement: () => null, ...hooks };
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(source)();
  assert.ok(loaded, 'client module loaded');
  assert.equal(loaded.id, pkg.name, 'client id must equal package name');
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return React; });
  assert.ok(plugin.inject.includes('slots'));
  const slots = {
    inject(name, fn) { calls.push(['inject', name]); return fn(); },
    register(options, component) { calls.push(['register', options]); return () => {}; },
  };
  plugin.apply({ slots, get: () => undefined });
  assert.equal(calls[0][0], 'inject'); assert.equal(calls[0][1], 'conversation.input.dock');
  assert.equal(calls[1][0], 'register');
  assert.equal(calls[1][1].id, 'workflow-atlas-dock');
  assert.equal(typeof calls[1][1].inject, 'function');
  assert.equal(calls[2][0], 'inject'); assert.equal(calls[2][1], 'settings.section');
  assert.equal(calls[3][0], 'register');
  assert.equal(calls[3][1].name, 'settings.section');
  assert.equal(calls[3][1].id, 'workflow-atlas-settings');
  assert.equal(typeof calls[3][1].label, 'function');
  assert.match(calls[3][1].label(), /Workflow Atlas/);
  assert.equal(calls[4][0], 'inject'); assert.equal(calls[4][1], 'settings.section.icon');
  assert.equal(calls[5][0], 'register');
  assert.equal(calls[5][1].name, 'settings.section.icon');
  assert.equal(calls[5][1].id, 'workflow-atlas-settings', 'the nav icon shares the section id');
  assert.equal(calls[6][0], 'inject'); assert.equal(calls[6][1], 'shell.overlay');
  assert.equal(calls[7][0], 'register');
  assert.equal(calls[7][1].name, 'shell.overlay');
  assert.equal(calls[7][1].id, 'workflow-atlas-settings-overlay');
  delete globalThis.window;
});

test('the settings bridge opens the native Atlas section and falls back to the frame-wide Atlas settings dialog', () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  const opened = [];
  const nativeCtx = { slots: { entries: key => key === 'sidebar.settings' ? [{ store: { create: () => ({ actions: { openSection: id => opened.push(id) } }) } }] : [] } };
  assert.equal(plugin._internals.openSettingsFromShell(nativeCtx), true);
  assert.deepEqual(opened, ['workflow-atlas-settings']);
  assert.equal(plugin._internals.openSettingsFromShell({ slots: { entries: () => [] } }), false);
  plugin._internals.settingsDialog.setOpen(false);
  const ctx = { get: name => name === 'locale' ? { getSnapshot: () => ({ active: 'zh' }) } : undefined };
  assert.equal(expand(runtime.render(plugin._internals.AtlasSettingsOverlay, { ctx })), null);
  const openRuntime = testRuntime();
  let openLoaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { openLoaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const openPlugin = openLoaded.factory(id => { assert.equal(id, 'react'); return openRuntime.React; });
  delete globalThis.window;
  openPlugin._internals.settingsDialog.setOpen(true);
  const tree = expand(openRuntime.render(openPlugin._internals.AtlasSettingsOverlay, { ctx }));
  const modal = findAll(tree, n => n.props?.className === 'atlas-settings-modal')[0];
  assert.equal(modal.props.role, 'dialog');
  assert.equal(modal.props['aria-modal'], 'true');
  const close = findAll(tree, n => n.type === 'button' && JSON.stringify(n.props.children).includes('关闭'))[0];
  close.props.onClick();
  assert.equal(openPlugin._internals.settingsDialog.open, false);
  const sectionIcon = expand(runtime.render(plugin._internals.SettingsSectionIcon, { size: 18, active: true }));
  assert.equal(sectionIcon.type, 'svg');
  assert.equal(sectionIcon.props.width, 18);
  assert.equal(sectionIcon.props.height, 18);
  assert.equal(sectionIcon.props['aria-hidden'], 'true');
  assert.equal(findAll(sectionIcon, n => n.type === 'rect').length, 4, 'Atlas uses its own four-lane brand glyph in Settings navigation');
  assert.equal(findAll(sectionIcon, n => n.type === 'circle').length, 0, 'the section icon is not the dock gear');
  const style = plugin._internals.STYLE;
  assert.match(style, /\.atlas-icon-btn\[data-spinning="true"\] svg\{animation:atlas-spin \.72s linear infinite;transform-origin:50% 50%/);
  assert.match(style, /\.atlas-settings-overlay\{position:fixed;inset:0;/);
});

test('Atlas custom select renders its own option menu with selected state and value callbacks', () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  let selected = null;
  const menu = {
    owner: 'test-select', value: 'studio', ariaLabel: 'Company', style: { position: 'fixed', top: '40px', width: '220px' },
    options: [{ key: '0', value: 'studio', label: 'Atlas Studio' }, { key: '1', value: 'lean', label: 'Lean Pair' }],
    onSelect: value => { selected = value; },
  };
  plugin._internals.floatingSelect.set(menu);
  const tree = expand(runtime.render(plugin._internals.AtlasSelectMenu, { menu }));
  assert.equal(findAll(tree, n => n.props?.['data-atlas-select-menu'] === 'true').length, 1);
  assert.equal(tree.props.role, 'listbox');
  assert.equal(tree.props['aria-label'], 'Company');
  assert.match(tree.props.style.top, /40px/);
  const options = findAll(tree, n => n.props?.role === 'option');
  assert.equal(options.length, 2);
  assert.equal(options[0].props['aria-selected'], 'true');
  assert.equal(options[1].props['aria-selected'], 'false');
  assert.equal(findAll(options[0], n => n.type === 'svg').length, 1, 'selected row has a checkmark');
  assert.equal(findAll(options[1], n => n.type === 'svg').length, 0);
  options[1].props.onClick();
  assert.equal(selected, 'lean');
  assert.equal(plugin._internals.floatingSelect.menu, null);
  const style = plugin._internals.STYLE;
  assert.match(style, /\.atlas-select-menu\{position:fixed;z-index:120;/);
  assert.match(style, /\.atlas-select-option:hover\{background:var\(--dsw-alias-interactive-bg-hover/);
});

function testRuntime(runEffects = false) {
  const states = new Map();
  const refs = new Map();
  const effects = [];
  let cursor = 0;
  const React = {
    createElement(type, props, ...children) {
      return { type, props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children } };
    },
    useState(initial) {
      const i = cursor++;
      if (!states.has(i)) states.set(i, typeof initial === 'function' ? initial() : initial);
      return [states.get(i), next => states.set(i, typeof next === 'function' ? next(states.get(i)) : next)];
    },
    useRef(initial) { const i = cursor++; if (!refs.has(i)) refs.set(i, { current: initial }); return refs.get(i); },
    useEffect(fn) { if (runEffects) effects.push(fn); },
    useCallback(fn) { return fn; },
  };
  return {
    React,
    render(fn, props) {
      cursor = 0; effects.length = 0;
      const out = fn(props);
      if (runEffects) for (const effect of effects) effect();
      return out;
    },
  };
}

function expand(node) {
  if (Array.isArray(node)) return node.map(expand);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.type === 'function') return expand(node.type(node.props));
  return { ...node, props: { ...node.props, children: expand(node.props.children) } };
}
function findAll(node, predicate, out = []) {
  if (Array.isArray(node)) { for (const child of node) findAll(child, predicate, out); return out; }
  if (!node || typeof node !== 'object') return out;
  if (predicate(node)) out.push(node);
  findAll(node.props?.children, predicate, out);
  return out;
}

test('dock exposes an expandable, animated, interactive execution card with a human-gate composer handoff', () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  assert.equal(plugin.inject.includes('slots'), true);
  const { RunCard, COPY, actionOf } = plugin._internals;
  const now = Date.now();
  const baseRun = {
    id: 'atlas-test', title: 'Build the new dock', stage: 'execute', tier: 'full', revision: 39, planVersion: 2,
    updatedAt: new Date(now - 8000).toISOString(), confirmation: null, nextAction: 'legacy English hint',
    lanes: [{ id: 'impl-ui', role: 'frontend', status: 'dispatched', planVersion: 2, review: 'pass', reviewSource: 'spawned' }],
    agents: { used: 3, running: 1, limit: 16 },
  };
  let settingsOpened = 0;
  const props = { run: baseRun, lang: 'zh', t: COPY.zh, now, onRefresh: () => {}, onOpenSettings: () => { settingsOpened++; }, refreshing: false, lastSync: now, error: null, inputActions: undefined };
  let tree = expand(runtime.render(RunCard, props));
  const summary = findAll(tree, n => n.props?.className === 'atlas-head')[0];
  assert.equal(summary.props['aria-expanded'], false);
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-content').length, 0, 'collapsed run renders only the native-style 36px row');
  assert.ok(findAll(tree, n => n.props?.className === 'atlas-shimmer' && n.props['data-active'] === 'true').length >= 1, 'live stage uses the shimmer');
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-title')[0].props.children, 'Workflow Atlas');
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-shimmer-text')[0].props.children, '执行中');
  assert.ok(findAll(tree, n => n.props?.className === 'atlas-summary-text')[0].props.children.some(c => typeof c === 'string' && c.includes('Build the new dock')));
  assert.equal(actionOf(baseRun, COPY.zh), COPY.zh.actions.execute);
  assert.equal(COPY.en.agentUsage.replace('{used}', '3').replace('{limit}', '16').replace('{running}', '0'), 'Spawned 3/16 · 0 running');
  assert.match(COPY.zh.agentUsage, /当前运行 \{running\}/);
  assert.doesNotMatch(COPY.en.revisionWaiting, /cancelled/i, 'ordinary review findings are not a human plan cancellation');
  assert.doesNotMatch(COPY.zh.revisionWaiting, /取消/, 'ordinary review findings are not a human plan cancellation');
  const readyRun = { ...baseRun, lanes: [{ ...baseRun.lanes[0], status: 'accepted' }] };
  assert.equal(actionOf(readyRun, COPY.zh), COPY.zh.actions.executeReady);
  summary.props.onClick();
  tree = expand(runtime.render(RunCard, props));
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-content').length, 1);
  const lane = findAll(tree, n => n.props?.className === 'atlas-item')[0];
  assert.equal(lane.props['data-status'], 'dispatched');
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-item-name')[0].props.children, 'impl-ui');
  assert.match(findAll(tree, n => n.props?.className === 'atlas-item-meta')[0].props.children, /已独立评审/);
  const iconButtons = findAll(tree, n => n.props?.className === 'atlas-icon-btn');
  assert.equal(iconButtons.length, 2, 'settings and refresh are native-style icon actions');
  const settingsButton = iconButtons.find(n => n.props['data-action'] === 'settings');
  assert.equal(settingsButton.props.title, COPY.zh.settings);
  assert.equal(settingsButton.props['aria-label'], COPY.zh.settings);
  settingsButton.props.onClick();
  assert.equal(settingsOpened, 1, 'the gear opens the Atlas settings destination provided by the slot bridge');
  const refreshButton = iconButtons.find(n => n.props['data-action'] === 'refresh');
  assert.equal(refreshButton.props['data-spinning'], undefined);
  assert.ok(findAll(refreshButton.props.children, n => n.type === 'path').length === 4, 'refresh uses four clean arc/arrow strokes');
  const spinning = expand(runtime.render(plugin._internals.RefreshButton, { t: COPY.zh, refreshing: true, onRefresh: () => {} }));
  assert.equal(spinning.props['data-spinning'], 'true');
  assert.equal(spinning.props['aria-busy'], 'true');
  assert.equal(spinning.props.disabled, true);
  assert.ok(findAll(tree, n => n.props?.className === 'atlas-foot').length === 1);
  assert.match(findAll(tree, n => n.props?.className === 'atlas-next-text')[0].props.children, /只允许已批准范围/);
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-gate').length, 0);

  let draft = null;
  const zhLine = '我批准《Build the new dock》的第 2 版计划，可以开始执行。';
  const enLine = 'I approve plan v2 for "Build the new dock". Start execution.';
  const gatedRun = { ...baseRun, stage: 'human_plan', confirmation: zhLine, confirmations: { zh: zhLine, en: enLine } };
  const gated = { ...props, run: gatedRun, inputActions: { setDraft(text) { draft = text; } } };
  tree = expand(runtime.render(RunCard, gated));
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-gate').length, 1);
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-directive')[0].props.children, zhLine, 'the user reads a normal sentence, never a hash');
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-token').length, 0);
  const buttons = findAll(tree, n => n.type === 'button');
  const insert = buttons.find(n => JSON.stringify(n.props.children).includes('填入输入框'));
  const copy = buttons.find(n => JSON.stringify(n.props.children).includes('复制这句话'));
  assert.ok(insert, 'human gate offers an insert-into-composer action');
  assert.ok(copy, 'human gate offers a copy action');
  insert.props.onClick();
  assert.equal(draft, zhLine, 'interaction fills the composer with the readable sentence and never sends on the human behalf');
  const english = expand(runtime.render(RunCard, { ...gated, lang: 'en', t: COPY.en }));
  assert.equal(findAll(english, n => n.props?.className === 'atlas-directive')[0].props.children, enLine, 'the dock shows the localized readable sentence');
  const source = readFileSync(join(root, 'client.js'), 'utf8');
  assert.doesNotMatch(source, /atlas-human|复制口令|atlas-token/);
  assert.match(source, /atlas-shimmer-sweep/);
  assert.match(source, /steps\(48,end\)/);
  assert.match(source, /prefers-reduced-motion:reduce/);
  const styleCss = plugin._internals.STYLE;
  assert.equal((styleCss.match(/gradient\(/g) ?? []).length, 2, 'the only gradients are the two transparent shimmer mask declarations');
  assert.match(styleCss, /\.atlas-card\{[^}]*background:var\(--dsw-specific-menu,var\(--dsw-alias-bg-layer-1/);
  assert.match(styleCss, /box-shadow:var\(--dsw-elevation-panel/);
  assert.match(styleCss, /border-radius:var\(--dsw-radius-lg/);
  assert.match(styleCss, /\.atlas-title\{[^}]*font-size:13px;line-height:24px;font-weight:500/);
  assert.match(styleCss, /\.atlas-item\{[^}]*gap:10px;min-width:0;font-size:13px;line-height:20px/);
  assert.match(styleCss, /--dsw-alias-label-deep-diving-shimmer/);
  assert.match(styleCss, /--atlas-cool:color-mix\(in srgb,var\(--dsw-alias-brand-primary/);
  assert.match(styleCss, /--atlas-good:color-mix\(in srgb,var\(--dsw-alias-state-success-primary/);
  assert.doesNotMatch(styleCss, /(?:radial-gradient|conic-gradient|atlas-hairline|bar-sheen|atlas-progress|atlas-stage-pill|atlas-mark)/);
  assert.doesNotMatch(source, /\.submit\(/);
});

test('dock stays mounted while idle and follows the host composer width variables', () => {
  const runtime = testRuntime();
  let loaded = null;
  const source = readFileSync(join(root, 'client.js'), 'utf8');
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(source)();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  const ctx = { get: name => name === 'locale' ? { getSnapshot: () => ({ active: 'zh' }) } : undefined };
  const tree = expand(runtime.render(plugin._internals.AtlasDock, { ctx, sessionId: 'session-idle', inputActions: undefined }));
  assert.equal(tree.props.className, 'atlas-root');
  assert.equal(tree.props['data-atlas-dock'], 'true');
  const card = findAll(tree, n => n.type === 'section')[0];
  assert.ok(card, 'an idle conversation still renders the Atlas card');
  assert.equal(card.props['data-idle'], 'true');
  assert.equal(card.props['data-open'], 'false');
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-title')[0].props.children, 'Workflow Atlas');
  assert.match(findAll(tree, n => n.props?.className === 'atlas-summary-text')[0].props.children[0], /待命中 · 当前对话暂无运行/);
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-shimmer').length, 0, 'idle text stays native neutral without the activity shimmer');
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-content').length, 0);
  const summary = findAll(tree, n => n.props?.className === 'atlas-head')[0];
  summary.props.onClick();
  const opened = expand(runtime.render(plugin._internals.AtlasDock, { ctx, sessionId: 'session-idle', inputActions: undefined }));
  assert.equal(findAll(opened, n => n.props?.className === 'atlas-content').length, 1);
  assert.match(findAll(opened, n => n.props?.className === 'atlas-message')[0].props.children, /正在读取公司与员工/);
  assert.match(JSON.stringify(findAll(opened, n => n.props?.className === 'atlas-foot')[0].props.children), /空闲 · 0 个子代理/);
  const style = findAll(tree, n => n.type === 'style')[0].props.children;
  assert.match(style, /--dsh-composer-card-max-width/);
  assert.match(style, /--dsh-composer-side-clearance/);
  assert.match(style, /width:calc\(100% - var\(--dsh-composer-side-clearance,16px\) - var\(--dsh-composer-side-clearance,16px\) - var\(--dsh-composer-dock-inset,8px\)/);
  assert.match(style, /max-width:calc\(var\(--dsh-composer-card-max-width,912px\) - var\(--dsh-composer-dock-inset,8px\)/);
  assert.match(style, /margin:0 auto/);
});

const ORG_FIXTURE = {
  companies: [
    { id: 'studio', name: 'Atlas Studio', nameZh: 'Atlas Studio', description: 'Our house team', leader: 'tech-lead', employees: ['tech-lead', 'frontend-developer', 'ui-designer', 'code-reviewer'], source: 'builtin', seats: { frontend: 'frontend-developer', reviewer: 'code-reviewer' } },
    { id: 'lean', name: 'Lean Pair', leader: 'tech-lead', employees: ['tech-lead', 'software-engineer', 'code-reviewer'], source: 'builtin', seats: {} },
  ],
  employees: [
    { id: 'tech-lead', name: 'Tech Lead', description: 'Owns the outcome with the user.', skills: [], source: 'builtin' },
    { id: 'frontend-developer', name: 'Frontend Developer', description: 'Builds accessible UI.', skills: ['frontend-skill'], source: 'builtin' },
    { id: 'ui-designer', name: 'UI Designer', description: 'Designs restrained interfaces.', skills: ['design-skill'], source: 'builtin' },
    { id: 'code-reviewer', name: 'Code Reviewer', description: 'Independent review.', skills: ['review-skill'], source: 'builtin' },
    { id: 'software-engineer', name: 'Software Engineer', description: 'Bounded implementation.', skills: [], source: 'builtin' },
  ],
  installedSkills: [
    { name: 'frontend-skill', description: 'Frontend guidance', source: 'user-dsh', modelInvocable: true },
    { name: 'design-skill', description: 'Design guidance', source: 'user-dsh', modelInvocable: true },
    { name: 'review-skill', description: 'Review guidance', source: 'user-dsh', modelInvocable: true },
    { name: 'shared-skill', description: 'Extra installed skill', source: 'user-dsh', modelInvocable: true },
    { name: 'user-only-skill', description: 'User invoked only', source: 'user-dsh', modelInvocable: false },
  ],
  modelCatalog: {
    available: true, default: { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' }, failures: [],
    groups: [
      { id: 'deepseek-account', name: 'DeepSeek Account', models: [
        { id: 'deepseek-flash', name: 'DeepSeek Flash', description: 'Fast default', reasoning: { defaultEffort: 'high', efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }] } },
        { id: 'deepseek-pro', name: 'DeepSeek Pro', description: 'Stronger model', reasoning: { defaultEffort: 'high', efforts: [{ id: 'high', name: 'High' }] } },
      ] },
      { id: 'local', name: 'Local Provider', models: [{ id: 'llama-local', name: 'Llama Local' }] },
    ],
  },
  localContext: { platform: 'win32', architecture: 'x64', nodeVersion: 'v24.0.0', skills: { total: 5, modelInvocable: 4, error: null }, models: { available: true, default: { provider: 'deepseek-account', model: 'deepseek-flash', reasoningEffort: 'high' }, providers: 2, models: 3 }, workspaces: [{ id: 'w1', title: 'Atlas', path: 'A:\\atlas', skills: 1 }] },
  pendingLeader: null,
};

test('only /atlas is registered, with its icon, and its popup exposes every subcommand and leader candidate', async () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  const notices = [];
  let settingsOpened = 0;
  let posted = null;
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/workflow-atlas/leader' && options.method === 'POST') {
      posted = JSON.parse(options.body);
      return { ok: true, json: async () => ({ ok: true, pendingLeader: { companyId: posted.companyId, leaderId: posted.leaderId } }) };
    }
    if (url === '/workflow-atlas/leader/clear' && options.method === 'POST') return { ok: true, json: async () => ({ ok: true, cleared: true, leaderSelection: null }) };
    if (url.startsWith('/workflow-atlas/runs?')) return { ok: true, json: async () => [{ id: 'atlas-cmd', stage: 'execute', revision: 7, title: 'Command run', staffing: { status: 'pending' } }] };
    if (url.startsWith('/workflow-atlas/history?')) return { ok: true, json: async () => ({ total: 1, runs: [{ title: 'Command run', stage: 'execute', revision: 7, agents: { used: 2, limit: 8 }, staffingIssues: [] }] }) };
    return { ok: true, json: async () => ORG_FIXTURE };
  };
  try {
    const ctx = {
      get(name) {
        if (name === 'sessions') return { scope: () => ({ get: key => key === 'conversation' ? { input: { for: () => ({ notify: (level, text) => notices.push({ level, text }) }) } } : undefined }) };
        return undefined;
      },
    };
    const commands = plugin._internals.createAtlasCommands(ctx, { openSettings: () => { settingsOpened++; }, isZh: () => true });
    assert.equal(commands.length, 1, 'DSH must expose only one Atlas top-level slash command');
    const command = commands[0];
    assert.equal(command.name, 'atlas');
    assert.equal(command.label(), 'Atlas');
    assert.equal(typeof command.icon, 'function');
    const glyph = expand(runtime.render(command.icon, { size: 16 }));
    assert.equal(glyph.type, 'svg');
    assert.equal(glyph.props.width, 16);
    assert.equal(glyph.props.children.length, 4, 'the Atlas brand glyph appears on /atlas');
    assert.ok(command.description().length > 0);
    assert.equal(command.available({ sessionId: 's1' }), true);
    assert.equal(command.ui.kind, 'popupSelect');
    const session = { sessionId: 's1' };
    const options = await command.ui.options(session, new AbortController().signal);
    const subcommands = options.filter(option => option.id.startsWith('command:'));
    assert.deepEqual(subcommands.map(option => option.id), ['command:atlas', 'command:atlas-settings', 'command:atlas-clear-leader', 'command:atlas-employees', 'command:atlas-models', 'command:atlas-skills', 'command:atlas-history']);
    assert.ok(options.some(option => option.id === 'leader:ui-designer' && option.group.label === '选择主负责人'));
    assert.ok(options.some(option => option.id === 'leader:code-reviewer'));
    await command.ui.onSelect({ id: 'leader:ui-designer', label: 'UI Designer' }, session);
    assert.deepEqual(posted, { sessionId: 's1', leaderId: 'ui-designer' });
    assert.match(notices.at(-1).text, /已将「UI Designer」选为当前对话的主负责人/);
    await command.ui.onSelect({ id: 'command:atlas-settings' }, session);
    assert.equal(settingsOpened, 1);
    await command.ui.onSelect({ id: 'command:atlas-clear-leader' }, session);
    assert.match(notices.at(-1).text, /主负责人选择已清除/);
    await command.ui.onSelect({ id: 'command:atlas' }, session);
    assert.match(notices.at(-1).text, /atlas-cmd · execute · rev 7 · Command run · 待确认组队/);
    await command.ui.onSelect({ id: 'command:atlas-models' }, session);
    assert.match(notices.at(-1).text, /deepseek-account \/ deepseek-flash \/ high/);
    await command.ui.onSelect({ id: 'command:atlas-skills' }, session);
    assert.match(notices.at(-1).text, /共 5 个，4 个可供子代理加载/);
    assert.doesNotMatch(notices.at(-1).text, /user-dsh/, 'Skill names are listed without source detail');
    await command.ui.onSelect({ id: 'command:atlas-history' }, session);
    assert.match(notices.at(-1).text, /Command run · execute · rev 7 · 2\/8 A/);
  } finally { delete globalThis.fetch; }
});

test('idle dock chooses a leader independently, attaches an optional company preset, saves and can clear', async () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  let submitted = null;
  let cleared = 0;
  const props = {
    lang: 'zh', t: plugin._internals.COPY.zh, now: Date.now(), lastSync: Date.now(), error: null, refreshing: false, onRefresh: () => {}, onOpenSettings: () => {},
    organization: ORG_FIXTURE, organizationError: null, pendingLeader: null,
    leaderDraft: { companyId: 'studio', leaderId: 'tech-lead' }, onLeaderDraft: draft => { props.leaderDraft = draft; },
    onSelectLeader: async draft => { submitted = draft; }, onClearLeader: () => { cleared++; }, leaderSaving: false, leaderClearing: false, leaderNotice: null, leaderError: null,
  };
  let tree = expand(runtime.render(plugin._internals.IdleCard, props));
  const summary = findAll(tree, n => n.props?.className === 'atlas-head')[0];
  summary.props.onClick();
  tree = expand(runtime.render(plugin._internals.IdleCard, props));
  assert.equal(findAll(tree, n => n.props?.['data-action'] === 'settings').length, 1, 'idle dock also exposes the Atlas settings gear');
  assert.equal(findAll(tree, n => n.props?.['data-action'] === 'refresh').length, 1);
  const selects = findAll(tree, n => n.props?.['data-atlas-select-trigger'] === 'true');
  assert.equal(selects.length, 2, 'main leader and optional company selectors');
  assert.equal(selects[0].props.value, 'tech-lead');
  assert.equal(selects[1].props.value, 'studio');
  selects[0].props.onChange({ target: { value: 'software-engineer' } });
  assert.deepEqual(props.leaderDraft, { companyId: 'studio', leaderId: 'software-engineer' }, 'leader can be any employee even when a company preset is attached');
  selects[1].props.onChange({ target: { value: 'lean' } });
  assert.deepEqual(props.leaderDraft, { companyId: 'lean', leaderId: 'tech-lead' });
  props.leaderDraft = { companyId: 'studio', leaderId: 'tech-lead' };
  const button = findAll(tree, n => n.type === 'button' && n.props?.className === 'atlas-btn')[0];
  button.props.onClick();
  assert.deepEqual(submitted, { companyId: 'studio', leaderId: 'tech-lead' });
  const savedProps = { ...props, pendingLeader: { companyId: 'studio', leaderId: 'tech-lead' } };
  const savedTree = expand(runtime.render(plugin._internals.IdleCard, savedProps));
  const savedButton = findAll(savedTree, n => n.type === 'button' && n.props?.className === 'atlas-btn')[0];
  assert.equal(savedButton.props.disabled, true);
  assert.match(JSON.stringify(savedTree), /继续在对话中向这位负责人交办任务/);
  const clearButton = findAll(savedTree, n => n.type === 'button' && JSON.stringify(n.props.children).includes('清除负责人'))[0];
  clearButton.props.onClick();
  assert.equal(cleared, 1);
});

test('staffing panel defaults from the company, updates employee and skills, and hands the full draft to confirm', () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  const run = {
    id: 'atlas-team', title: 'Staff the job', stage: 'branch', company: { id: 'studio', name: 'Atlas Studio' }, leader: { id: 'tech-lead', name: 'Tech Lead' },
    staffing: { status: 'pending', companyId: 'studio', proposedAt: '2026-12-19T12:00:00.000Z', assignments: { ui: { plannerEmployeeId: 'frontend-developer', plannerSkills: ['frontend-skill'], workerEmployeeId: 'software-engineer', workerSkills: [], reviewerEmployeeId: 'code-reviewer', reviewerSkills: ['review-skill'] } } },
    lanes: [{ id: 'ui', role: 'frontend', status: 'pending' }],
  };
  let confirmed = null;
  const props = { run, t: plugin._internals.COPY.zh, organization: ORG_FIXTURE, onConfirm: (runId, draft) => { confirmed = { runId, draft }; }, saving: false, error: null };
  let tree = expand(runtime.render(plugin._internals.StaffingPanel, props));
  let selects = findAll(tree, n => n.props?.['data-atlas-select-trigger'] === 'true');
  assert.equal(selects.length, 3, 'planner, worker and reviewer selects');
  assert.equal(selects[0].props.value, 'frontend-developer');
  assert.equal(selects[1].props.value, 'software-engineer');
  assert.equal(selects[2].props.value, 'code-reviewer');
  assert.ok(findAll(tree, n => n.type === 'option').filter(n => n.props?.key === 'code-reviewer').length >= 1);
  selects[1].props.onChange({ target: { value: 'ui-designer' } });
  tree = expand(runtime.render(plugin._internals.StaffingPanel, props));
  selects = findAll(tree, n => n.props?.['data-atlas-select-trigger'] === 'true');
  assert.equal(selects[0].props.value, 'frontend-developer', 'Planner stays a separate seat');
  assert.equal(selects[1].props.value, 'ui-designer');
  assert.equal(selects[2].props.value, 'code-reviewer', 'reviewer stays independent from both Planner and Worker');
  const workerDetails = findAll(tree, n => n.props?.className === 'atlas-skills-details').find(details => JSON.stringify(findAll(details, n => n.type === 'summary')[0].props.children).includes(plugin._internals.COPY.zh.worker));
  let workerLabels = findAll(workerDetails, n => n.props?.className === 'atlas-skill-option');
  assert.equal(workerLabels.find(n => n.props?.key === 'design-skill').props.children[0].props.checked, true, 'Worker employee recommended skill becomes selected');
  const sharedLabel = workerLabels.find(n => n.props?.key === 'shared-skill');
  assert.equal(sharedLabel.props.children[0].props.checked, false, 'other installed DSH skills are offered');
  sharedLabel.props.children[0].props.onChange();
  tree = expand(runtime.render(plugin._internals.StaffingPanel, props));
  const confirm = findAll(tree, n => n.type === 'button' && n.props?.className === 'atlas-btn')[0];
  confirm.props.onClick();
  assert.equal(confirmed.runId, 'atlas-team');
  assert.equal(confirmed.draft.ui.plannerEmployeeId, 'frontend-developer');
  assert.deepEqual(confirmed.draft.ui.plannerSkills, ['frontend-skill']);
  assert.equal(confirmed.draft.ui.workerEmployeeId, 'ui-designer');
  assert.deepEqual(confirmed.draft.ui.workerSkills, ['design-skill', 'shared-skill']);
  assert.equal(confirmed.draft.ui.reviewerEmployeeId, 'code-reviewer');
  assert.deepEqual(confirmed.draft.ui.reviewerSkills, ['review-skill']);
});

test('organization settings editors create and edit employees with recommended skills', () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  let saved = null;
  const props = { initial: null, editing: false, organization: ORG_FIXTURE, t: plugin._internals.SETTINGS_COPY.zh, onCancel: () => {}, onSave: draft => { saved = draft; }, saving: false, error: null };
  let tree = expand(runtime.render(plugin._internals.EmployeeEditor, props));
  assert.equal(findAll(tree, n => n.type === 'button' && n.props.type === 'submit')[0].props.disabled, true);
  assert.match(JSON.stringify(findAll(tree, n => n.props?.['data-local-read'] === 'true')[0]), /4 个可供子代理加载/);
  assert.match(JSON.stringify(findAll(tree, n => n.props?.['data-local-read'] === 'true')[0]), /2 个 Provider 下的 3 个模型/);
  assert.match(JSON.stringify(findAll(tree, n => n.props?.['data-local-read'] === 'true')[0]), /deepseek-account \/ deepseek-flash \/ high/);
  assert.equal(findAll(tree, n => n.props?.className === 'atlas-check' && n.props?.key === 'user-only-skill').length, 0, 'user-only Skills are read but not offered to child agents');
  const newProviderSelect = findAll(tree, n => n.props?.['data-atlas-select-trigger'] === 'true' && n.props['aria-label'] === plugin._internals.SETTINGS_COPY.zh.routeProvider)[0];
  assert.equal(newProviderSelect.props.value, '');
  assert.ok(findAll(newProviderSelect, n => n.type === 'option').some(n => n.props.value === 'local'));
  assert.equal(findAll(tree, n => n.props?.['data-atlas-select-trigger'] === 'true' && n.props['aria-label'] === plugin._internals.SETTINGS_COPY.zh.routeModel)[0].props.disabled, true);
  findAll(tree, n => n.type === 'input' && n.props.placeholder === 'acme-builder')[0].props.onChange({ target: { value: 'acme-builder' } });
  findAll(tree, n => n.type === 'input' && n.props.placeholder === 'Acme Builder')[0].props.onChange({ target: { value: 'Acme Builder' } });
  findAll(tree, n => n.type === 'textarea')[0].props.onChange({ target: { value: 'Build with Acme patterns.' } });
  tree = expand(runtime.render(plugin._internals.EmployeeEditor, props));
  findAll(tree, n => n.props?.className === 'atlas-check' && n.props?.key === 'design-skill')[0].props.children[0].props.onChange();
  tree = expand(runtime.render(plugin._internals.EmployeeEditor, props));
  findAll(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  assert.deepEqual(saved, { id: 'acme-builder', name: 'Acme Builder', description: '', instructions: 'Build with Acme patterns.', skills: ['design-skill'] });
  const editing = { ...props, initial: { ...saved, source: 'custom' }, editing: true };
  const editTree = expand(runtime.render(plugin._internals.EmployeeEditor, editing));
  const idInput = findAll(editTree, n => n.type === 'input' && n.props.placeholder === 'acme-builder')[0];
  assert.equal(idInput.props.disabled, true, 'custom employee id is immutable after creation');
  assert.equal(findAll(editTree, n => n.type === 'textarea')[0].props.value, 'Build with Acme patterns.');
  const routeProps = { ...props, editing: true, initial: { ...saved, source: 'custom', route: { provider: 'deepseek-account', model: 'deepseek-flash', effort: 'high' } } };
  const routeRuntime = testRuntime();
  let routeLoaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { routeLoaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const routePlugin = routeLoaded.factory(id => { assert.equal(id, 'react'); return routeRuntime.React; });
  delete globalThis.window;
  let routeTree = expand(routeRuntime.render(routePlugin._internals.EmployeeEditor, routeProps));
  const provider = findAll(routeTree, n => n.props?.['data-atlas-select-trigger'] === 'true' && n.props['aria-label'] === routePlugin._internals.SETTINGS_COPY.zh.routeProvider)[0];
  const model = findAll(routeTree, n => n.props?.['data-atlas-select-trigger'] === 'true' && n.props['aria-label'] === routePlugin._internals.SETTINGS_COPY.zh.routeModel)[0];
  const effort = findAll(routeTree, n => n.props?.['data-atlas-select-trigger'] === 'true' && n.props['aria-label'] === routePlugin._internals.SETTINGS_COPY.zh.routeEffort)[0];
  assert.ok(model, 'model choices are read from the live local model catalog');
  assert.ok(findAll(routeTree, n => n.type === 'button' && JSON.stringify(n.props.children).includes('使用本机默认模型')).length === 1);
  assert.equal(provider.props.value, 'deepseek-account');
  assert.equal(model.props.value, 'deepseek-flash');
  assert.equal(effort.props.value, 'high');
  model.props.onChange({ target: { value: 'deepseek-pro' } });
  routeTree = expand(routeRuntime.render(routePlugin._internals.EmployeeEditor, routeProps));
  findAll(routeTree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  assert.deepEqual(saved.route, { provider: 'deepseek-account', model: 'deepseek-pro', effort: 'high' });
});

test('organization settings company editor manages members, leader and default seats', () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  let saved = null;
  const props = { initial: null, editing: false, organization: ORG_FIXTURE, t: plugin._internals.SETTINGS_COPY.zh, onCancel: () => {}, onSave: draft => { saved = draft; }, saving: false, error: null };
  let tree = expand(runtime.render(plugin._internals.CompanyEditor, props));
  assert.deepEqual(findAll(tree, n => n.type === 'input' && n.props.type === 'checkbox' && n.props.checked === true).length, 1, 'a new company starts with the first employee selected');
  findAll(tree, n => n.type === 'input' && n.props.placeholder === 'acme-team')[0].props.onChange({ target: { value: 'acme-team' } });
  findAll(tree, n => n.type === 'input' && n.props.placeholder === 'Acme Team')[0].props.onChange({ target: { value: 'Acme Team' } });
  for (const id of ['ui-designer', 'code-reviewer']) findAll(tree, n => n.props?.className === 'atlas-check' && n.props?.key === id)[0].props.children[0].props.onChange();
  tree = expand(runtime.render(plugin._internals.CompanyEditor, props));
  let selects = findAll(tree, n => n.props?.['data-atlas-select-trigger'] === 'true');
  assert.equal(selects.length, 7, 'leader + six default seats');
  selects[3].props.onChange({ target: { value: 'code-reviewer' } });
  selects[4].props.onChange({ target: { value: 'ui-designer' } });
  const [maxAgents, maxWorkers] = findAll(tree, n => n.type === 'input' && n.props.type === 'number');
  maxAgents.props.onChange({ target: { value: '8' } });
  maxWorkers.props.onChange({ target: { value: '3' } });
  tree = expand(runtime.render(plugin._internals.CompanyEditor, props));
  findAll(tree, n => n.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  assert.equal(saved.id, 'acme-team');
  assert.equal(saved.name, 'Acme Team');
  assert.equal(saved.leader, 'tech-lead');
  assert.deepEqual(saved.employees, ['tech-lead', 'ui-designer', 'code-reviewer']);
  assert.deepEqual(saved.seats, { reviewer: 'code-reviewer', frontend: 'ui-designer' });
  assert.deepEqual(saved.budget, { maxAgents: '8', maxWorkers: '3' });
});

test('the independent settings section loads the roster, switches tabs and opens the new-employee editor', async () => {
  const runtime = testRuntime(true);
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  const requests = [];
  globalThis.fetch = async (url, options) => { requests.push({ url, options }); return { ok: true, json: async () => ORG_FIXTURE }; };
  try {
    const ctx = { get: name => name === 'locale' ? { getSnapshot: () => ({ active: 'zh' }) } : undefined };
    runtime.render(plugin._internals.SettingsPage, { ctx });
    await new Promise(resolve => setTimeout(resolve, 0));
    let tree = expand(runtime.render(plugin._internals.SettingsPage, { ctx }));
    assert.ok(requests.some(r => r.url === '/workflow-atlas/organization'));
    assert.equal(findAll(tree, n => n.props?.className === 'atlas-settings-title')[0].props.children, 'Workflow Atlas 团队');
    assert.equal(findAll(tree, n => n.props['data-entity'] === 'company').length, 2);
    let tabs = findAll(tree, n => n.props?.role === 'tab');
    assert.equal(tabs[0].props['aria-selected'], 'true');
    tabs[1].props.onClick();
    tree = expand(runtime.render(plugin._internals.SettingsPage, { ctx }));
    assert.equal(findAll(tree, n => n.props['data-entity'] === 'employee').length, 5);
    const newEmployee = findAll(tree, n => n.type === 'button' && JSON.stringify(n.props.children).includes('新建员工'))[0];
    newEmployee.props.onClick();
    tree = expand(runtime.render(plugin._internals.SettingsPage, { ctx }));
    assert.equal(findAll(tree, n => n.props?.className === 'atlas-settings-form').length, 1);
    assert.equal(findAll(tree, n => n.type === 'h3')[0].props.children, '新建员工');
    assert.ok(findAll(tree, n => n.type === 'article').every(n => n.props['data-source'] === 'builtin'));
  } finally { delete globalThis.fetch; }
});

test('run audit history separates user-confirmed staffing from actual spawned children and flags mismatches', () => {
  const runtime = testRuntime();
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  const run = {
    id: 'atlas-audit', title: 'Ship the audit view', stage: 'execute', revision: 12, updatedAt: '2026-12-19T12:34:00.000Z',
    company: { id: 'studio', name: 'Atlas Studio' }, leader: { id: 'tech-lead', name: 'Tech Lead' },
    agents: { used: 1, running: 0, limit: 8, maxWorkers: 2 },
    staffing: { status: 'confirmed', assignments: { ui: { employeeId: 'frontend-developer', skills: ['frontend-skill'], reviewerEmployeeId: 'code-reviewer', reviewerSkills: ['review-skill'] } } },
    assignments: [{ childId: 'c1', kind: 'planner', laneId: 'ui', employee: 'frontend-developer', employeeSource: 'builtin', skills: ['frontend-skill'], route: { provider: 'deepseek-account', model: 'deepseek-flash', effort: 'high' }, stopReason: 'completed', reportDelivered: false }],
    staffingIssues: [],
    approvals: [{ kind: 'brief', version: null, at: '2026-12-19T12:00:00.000Z', actor: 'human', outcome: null, messageSeq: 3, reason: null }],
  };
  let tree = expand(runtime.render(plugin._internals.RunHistory, { history: [run], t: plugin._internals.SETTINGS_COPY.zh, lang: 'zh', organization: ORG_FIXTURE }));
  const card = findAll(tree, n => n.props?.className?.includes('atlas-audit-run'))[0];
  assert.ok(card, 'history run card renders as expandable details');
  const confirmed = findAll(tree, n => n.props?.['data-audit'] === 'confirmed')[0];
  const actual = findAll(tree, n => n.props?.['data-audit'] === 'actual')[0];
  assert.match(JSON.stringify(confirmed), /Frontend Developer/);
  assert.match(JSON.stringify(confirmed), /Code Reviewer/);
  assert.match(JSON.stringify(confirmed), /review-skill/);
  assert.match(JSON.stringify(actual), /planner · ui → Frontend Developer/);
  assert.match(JSON.stringify(actual), /deepseek-account \/ deepseek-flash \/ high/);
  assert.match(JSON.stringify(actual), /completed/);
  assert.match(JSON.stringify(tree), /brief · human · msg#3/);
  assert.equal(findAll(tree, n => n.props?.role === 'alert' && n.props?.className === 'atlas-audit-issues').length, 0);
  const mismatched = { ...run, assignments: [{ ...run.assignments[0], employee: 'code-reviewer' }], staffingIssues: ['planner ui: confirmed frontend-developer, spawned code-reviewer'] };
  const badTree = expand(runtime.render(plugin._internals.RunHistory, { history: [mismatched], t: plugin._internals.SETTINGS_COPY.zh, lang: 'zh', organization: ORG_FIXTURE }));
  assert.match(JSON.stringify(findAll(badTree, n => n.props?.className === 'atlas-audit-issues')[0]), /confirmed frontend-developer, spawned code-reviewer/);
});

test('settings import panel parses JSON, posts it with the chosen mode and merges the returned roster', async () => {
  const runtime = testRuntime(true);
  let loaded = null;
  globalThis.window = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  new Function(readFileSync(join(root, 'client.js'), 'utf8'))();
  const plugin = loaded.factory(id => { assert.equal(id, 'react'); return runtime.React; });
  delete globalThis.window;
  let state = { ...ORG_FIXTURE };
  let posted = null;
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/workflow-atlas/organization/import' && options.method === 'POST') {
      posted = JSON.parse(options.body);
      state = { ...state, companies: [...state.companies, { id: 'imported-co', name: 'Imported Co', source: 'custom', leader: 'tech-lead', employees: ['tech-lead', 'code-reviewer'], seats: {} }], backupAvailable: true };
      return { ok: true, json: async () => ({ ok: true, summary: { employees: 0, companies: 1 }, companies: state.companies, employees: state.employees, installedSkills: state.installedSkills, backupAvailable: true }) };
    }
    if (url.startsWith('/workflow-atlas/history')) return { ok: true, json: async () => ({ runs: [], total: 0 }) };
    if (url === '/workflow-atlas/organization/export') return { ok: true, json: async () => ({ format: 'workflow-atlas-organization', version: 1, employees: [], companies: [] }) };
    return { ok: true, json: async () => state };
  };
  try {
    const ctx = { get: name => name === 'locale' ? { getSnapshot: () => ({ active: 'zh' }) } : undefined };
    runtime.render(plugin._internals.SettingsPage, { ctx });
    await new Promise(resolve => setTimeout(resolve, 0));
    let tree = expand(runtime.render(plugin._internals.SettingsPage, { ctx }));
    findAll(tree, n => n.type === 'button' && JSON.stringify(n.props.children).includes('导入 JSON'))[0].props.onClick();
    tree = expand(runtime.render(plugin._internals.SettingsPage, { ctx }));
    const textarea = findAll(tree, n => n.type === 'textarea')[0];
    const payload = { format: 'workflow-atlas-organization', version: 1, employees: [], companies: [{ id: 'imported-co', name: 'Imported Co', leader: 'tech-lead', employees: ['tech-lead', 'code-reviewer'], seats: {} }] };
    textarea.props.onChange({ target: { value: JSON.stringify(payload) } });
    tree = expand(runtime.render(plugin._internals.SettingsPage, { ctx }));
    const confirm = findAll(tree, n => n.type === 'button' && JSON.stringify(n.props.children).includes('校验并导入'))[0];
    await confirm.props.onClick();
    await new Promise(resolve => setTimeout(resolve, 0));
    tree = expand(runtime.render(plugin._internals.SettingsPage, { ctx }));
    assert.deepEqual(posted, { payload, mode: 'merge' });
    assert.ok(findAll(tree, n => n.props?.['data-id'] === 'imported-co').length >= 1, 'returned roster is merged into the page');
    assert.match(JSON.stringify(tree), /已导入：自定义员工 0，公司 1/);
    assert.equal(findAll(tree, n => n.type === 'textarea').length, 0, 'import panel closes after success');
  } finally { delete globalThis.fetch; }
});

test('locale resources and patch reference the plugin row', () => {
  for (const lang of ['en', 'zh']) {
    const locale = JSON.parse(readFileSync(join(root, 'locale', `${lang}.json`), 'utf8'));
    assert.ok(locale.meta.title); assert.ok(locale.meta.description);
  }
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8');
  assert.match(patch, /name: dsh-workflow-atlas/);
  const icon = readFileSync(join(root, 'icon.svg'), 'utf8');
  assert.match(icon, /^<svg[^>]*viewBox="0 0 36 36"/);
});
