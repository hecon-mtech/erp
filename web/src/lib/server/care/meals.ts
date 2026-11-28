import { db } from '../db.ts';
import { CareError, day, instant, invalid, text } from './input.ts';
import { effective } from './planning.ts';

const servings = ['breakfast', 'lunch', 'dinner', 'snack'];
const intakeValues = ['none', 'refused', 'less_than_half', 'half', 'half_or_more', 'full', 'unknown'];
const optional = (value: unknown, key: string) => (value == null ? null : text(value, key));

export function listMeals(admissionId: number, dateValue: unknown) {
  const date = day(dateValue, 'date');
  if (!db().prepare('SELECT id FROM admission WHERE id=?').get(admissionId))
    throw new CareError(404, 'admission_not_found', '입소 건을 찾을 수 없습니다.');
  const start = Date.parse(date + 'T00:00:00+09:00') / 1000;
  const meals = db()
    .prepare(
      `
    SELECT r.id, r.status, r.occurred_at AS occurredAt, r.recorded_at AS recordedAt,
      i.plan_id AS planVersionId, i.id AS planItemId, i.service_code AS serviceCode,
      m.planned_diet AS plannedDiet, i.assistance_level AS plannedHelp, r.actual_diet AS actualDiet,
      r.actual_help AS actualHelp,r.intake,r.reason,r.observation,r.action_taken AS actionTaken,
      r.performer,r.recorder
    FROM care_plan_version p JOIN care_plan_item i ON i.plan_id=p.id JOIN meal_record r ON r.item_id=i.id
    LEFT JOIN care_plan_meal m ON m.item_id=i.id
    WHERE p.admission_id=? AND r.occurred_at>=? AND r.occurred_at<? ORDER BY r.occurred_at,r.id
  `
    )
    .all(admissionId, start, start + 86400);
  return { admissionId, date, meals };
}

export function recordMeal(admissionId: number, f: Record<string, unknown>, actor: string) {
  const at = instant(f.occurredAt, 'occurredAt');
  const serving = text(f.meal, 'meal');
  const status = text(f.status, 'status');
  if (!servings.includes(serving)) invalid('meal');
  if (!['provided', 'not_provided', 'not_applicable'].includes(status)) invalid('status');
  const stay = db()
    .prepare('SELECT admitted_at,discharged_at FROM admission WHERE id=?')
    .get(admissionId);
  if (!stay) throw new CareError(404, 'admission_not_found', '입소 건을 찾을 수 없습니다.');
  if (at < Number(stay.admitted_at) || (stay.discharged_at !== null && at >= Number(stay.discharged_at)))
    throw new CareError(409, 'outside_admission', '입소 기간에 해당하는 시각을 입력해 주세요.');
  const date = new Date((at + 9 * 3600) * 1000).toISOString().slice(0, 10);
  const active = effective(admissionId, date).plan;
  if (
    f.planItemId != null &&
    (typeof f.planItemId !== 'number' || !Number.isSafeInteger(f.planItemId) || f.planItemId < 1)
  )
    invalid('planItemId');
  const matches =
    active?.items.filter(
      (i) =>
        (i.service_code === serving || i.service_code === 'meal.' + serving) &&
        (f.planItemId == null || i.id === f.planItemId)
    ) ?? [];
  if (matches.length !== 1)
    throw new CareError(
      409,
      'plan_item_required',
      matches.length
        ? '해당 끼니의 계획 항목이 여러 개입니다. planItemId를 지정해 주세요.'
        : '당시 유효한 해당 끼니의 계획 항목을 찾을 수 없습니다.'
    );
  const provided = status === 'provided';
  if (!provided && [f.actualDiet, f.actualHelp, f.intake].some((v) => v != null))
    invalid('미제공 항목의 실제 제공값');
  const diet = provided ? text(f.actualDiet, 'actualDiet') : null;
  const help = provided ? text(f.actualHelp, 'actualHelp') : null;
  const intake = provided ? text(f.intake, 'intake') : null;
  if (intake && !intakeValues.includes(intake)) invalid('intake');
  const reason = provided ? optional(f.reason, 'reason') : text(f.reason, 'reason');
  const item = matches[0];
  const result = db()
    .prepare(
      `
    INSERT INTO meal_record(item_id,occurred_at,status,actual_diet,actual_help,intake,reason,observation,action_taken,performer,recorder)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
  `
    )
    .run(
      item.id,
      at,
      status,
      diet,
      help,
      intake,
      reason,
      optional(f.observation, 'observation'),
      optional(f.actionTaken, 'actionTaken'),
      provided ? actor : null,
      actor
    );
  return {
    mealId: Number(result.lastInsertRowid),
    admissionId,
    planVersionId: item.plan_id,
    planItemId: item.id,
    date,
    status
  };
}
