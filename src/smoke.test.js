import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as A from './atlas.js';

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-model-'));
  const r = A.createRun({ title: 'test', workspace: dir });
  r.brief = {
    goal: 'deliver', acceptance: ['works'], constraints: ['local only'],
    evidence: ['fixture files read'], outOfScope: ['Unrelated files'],
  };
  A.previewBrief(r, r.revision);
  A.confirmBrief(r, { expected: r.revision, actor: 'human', directive: r.id });
  return { dir, r };
}
const lane = (id, role, scope) => ({ id, role, scope });
const plan = (summary, scope) => ({ summary, approach: 'small', scope, questions: ['No open questions'] });

test('human approval is digest-bound and cannot be asserted by Main', () => {
  const { dir, r } = fixture();
  try {
    A.classify(r, { tier: 'full', lanes: [
      lane('frontend', 'frontend', ['src/a.js']),
      lane('backend', 'backend', ['src/b.js']),
      lane('lead', 'lead', ['a.md', 'b.md']),
    ], expected: r.revision });
    A.setPlan(r, { laneId: 'frontend', plan: plan('front', ['src/a.js']), expected: r.revision });
    assert.equal(r.stage, 'branch');
    A.acceptReview(r, { laneId: 'frontend', review: { actor: 'rev', version: 1, outcome: 'pass' }, expected: r.revision });
    A.setPlan(r, { laneId: 'backend', plan: plan('back', ['src/b.js']), revise: true, expected: r.revision });
    A.acceptReview(r, { laneId: 'backend', review: { actor: 'rev', version: 1, outcome: 'pass' }, expected: r.revision });
    assert.equal(r.approval, null);
    assert.throws(() => A.approvePlan(r, { actor: 'human', directive: '0:0', expected: r.revision, reason: 'no' }));
    A.integrateLead(r, {
      laneId: 'lead', expected: r.revision,
      cross: { contract: 'c', risk: 'r', cost: 'c', acceptance: 'a' },
      plan: { summary: 'integrated', approach: 'contracts', scope: ['a.md', 'b.md'], contributions: ['backend', 'frontend'], questions: ['No open questions'] },
    });
    assert.equal(r.stage, 'lead_review');
    const lead = r.lanes.find(l => l.id === 'lead');
    A.acceptReview(r, { laneId: 'lead', review: { actor: 'code-reviewer', version: lead.plan.version, outcome: 'pass' }, expected: r.revision });
    assert.equal(r.stage, 'human_plan');
    const c = r.approval;
    assert.throws(() => A.approvePlan(r, { actor: 'main', directive: `${c.version}:${c.digest}`, expected: r.revision, reason: 'yes' }));
    assert.throws(() => A.approvePlan(r, { actor: 'human', directive: '0:0', expected: r.revision, reason: 'yes' }));
    A.approvePlan(r, { actor: 'human', directive: `${c.version}:${c.digest}`, expected: r.revision, reason: 'yes' });
    assert.equal(r.stage, 'execute');
    A.markDispatched(r, { laneId: 'frontend', scope: ['src/a.js'], expected: r.revision });
    assert.equal(r.stage, 'execute');
    A.recordWorkerResult(r, { laneId: 'frontend', result: 'accept', report: { summary: 'done', changed: ['src/a.js'] }, expected: r.revision });
    assert.equal(r.lanes[0].status, 'accepted');
    assert.throws(() => A.requestChange(r, { title: 'patch', reason: 'repair', scope: ['*.js'], expected: r.revision }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('requesting changes invalidates the current approval and demands re-review', () => {
  const { dir, r } = fixture();
  try {
    A.classify(r, { tier: 'light', lanes: [lane('ui', 'frontend', ['src/app.js'])], expected: r.revision });
    A.setPlan(r, { laneId: 'ui', plan: plan('first', ['src/app.js']), expected: r.revision });
    A.acceptReview(r, { laneId: 'ui', review: { actor: 'rev', version: 1, outcome: 'changes', findings: ['tighten types'] }, expected: r.revision });
    assert.equal(r.stage, 'branch');
    assert.equal(r.lanes[0].status, 'changes-requested');
    A.setPlan(r, { laneId: 'ui', plan: plan('second', ['src/app.js']), expected: r.revision });
    assert.equal(r.lanes[0].plan.version, 2);
    A.acceptReview(r, { laneId: 'ui', review: { actor: 'rev', version: 2, outcome: 'pass' }, expected: r.revision });
    assert.ok(r.approval);
    assert.equal(r.stage, 'human_plan');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
