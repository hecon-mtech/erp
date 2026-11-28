import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { db } from '../src/lib/server/db.ts';
import { createPlan, editPlan, confirmPlan, effective } from '../src/lib/server/care/planning.ts';

test('a finite successor never reactivates its open-ended predecessor', () => {
  const previousCwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'mtech-history-'));
  try {
    for (const name of ['data', 'database']) mkdirSync(join(dir, name));
    copyFileSync(new URL('../database/example.sqlite', import.meta.url), join(dir, 'data/facility.sqlite'));
    copyFileSync(new URL('../database/template.sql', import.meta.url), join(dir, 'database/template.sql'));
    process.chdir(dir);
    const actor = 'training:planner';
    const { planVersionId } = createPlan(1, {
      previousVersionId: 2, changeReason: '기간 검수', effectiveFrom: '2026-11-15',
      effectiveUntil: '2026-11-20', assessmentIds: [1]
    }, actor);
    editPlan(planVersionId, {expectedRevision: 1, items: [{
      serviceCode: 'meal.lunch', assistanceLevel: '전적인 도움', frequency: '매일',
      count: 1, scheduledTime: '12:00', responsibleRole: 'care_worker'
    }]}, actor);
    assert.throws(() => confirmPlan(planVersionId, {expectedRevision: 2}, actor), /기간 검토/);
    confirmPlan(planVersionId, {expectedRevision: 2, reviewPeriod: true}, actor);
    const before = effective(1, '2026-11-14');
    assert.partialDeepStrictEqual(before, { plan: {id: 2, effective_until: null}, applicablePeriod: {through: '2026-11-14'} });
    assert.partialDeepStrictEqual(effective(1, '2026-11-15'), {plan:{id:planVersionId}});
    assert.equal(effective(1, '2026-11-21').plan, null);
    db().prepare("UPDATE admission SET discharged_at=unixepoch('2026-11-18T00:00:00+09:00') WHERE id=1").run();
    assert.equal(effective(1, '2026-11-17').applicablePeriod?.through, '2026-11-17');
    assert.equal(effective(1, '2026-11-18').plan, null);
    db().close();
  } finally {
    process.chdir(previousCwd);
    rmSync(dir, { recursive: true, force: true });
  }
});
