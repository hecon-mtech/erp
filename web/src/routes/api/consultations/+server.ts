import { db } from '#lib/server/db.ts';
import { command, query } from '#lib/server/care/http.ts';
import { CareError, day, instant, invalid, text } from '#lib/server/care/input.ts';

export const GET = query(({ url }) => {
  const date = day(url.searchParams.get('date'), '상담일');
  const start = instant(date + 'T00:00:00+09:00', '상담일');
  return { rows: db().prepare(`
    SELECT c.id, r.id AS residentId, r.name, c.occurred_at AS occurredAt,
      c.participant, c.summary, c.follow_up AS followUp, s.email AS recorder
    FROM consultation c JOIN resident r ON r.id=c.resident_id JOIN staff s ON s.google_sub=c.recorder
    WHERE c.occurred_at>=? AND c.occurred_at<? ORDER BY c.occurred_at DESC,c.id DESC
  `).all(start,start+86400) };
});

export const POST = command((_event, fields, actor) => {
  const resident = fields.residentId;
  if (typeof resident !== 'number' || !Number.isSafeInteger(resident) || resident < 1) invalid('수급자 번호');
  if (!db().prepare('SELECT 1 FROM resident WHERE id=?').get(resident))
    throw new CareError(404,'resident_not_found','수급자를 찾을 수 없습니다.');
  const at = instant(fields.occurredAt,'상담 시각');
  const who = fields.participant;
  if (who !== 'resident' && who !== 'guardian') invalid('상담 대상');
  const summary = text(fields.summary,'상담 내용');
  const followUp = fields.followUp == null ? null : text(fields.followUp,'후속 조치');
  const result = db().prepare(`INSERT INTO consultation(resident_id,occurred_at,participant,summary,follow_up,recorder)
    VALUES (?,?,?,?,?,?)`).run(resident,at,who,summary,followUp,actor);
  return { consultationId: Number(result.lastInsertRowid), residentId: resident };
}, 201, true);
