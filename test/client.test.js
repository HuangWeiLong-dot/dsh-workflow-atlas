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
  const hooks = { useState: v => [v, () => {}], useEffect: () => {}, useCallback: f => f };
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
  delete globalThis.window;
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
