import { db } from '#lib/server/db.ts';
import { query } from '#lib/server/care/http.ts';
import { invalid } from '#lib/server/care/input.ts';

export const GET = query(({ url }) => {
  const year = url.searchParams.get('year');
  if (!year || !/^[1-9]\d{3}$/.test(year) || year === '9999') invalid('year');
  // Half-open intervals at midnight in the facility's time zone. A readmission is a new stay.
  const rows = db().prepare(`
    WITH RECURSIVE months(month) AS (
      VALUES(1) UNION ALL SELECT month + 1 FROM months WHERE month < 12
    ), bounds AS (
      SELECT month, unixepoch(printf('%s-%02d-01', $year, month), '-9 hours') AS start,
             unixepoch(printf('%s-%02d-01', $year, month), '+1 month', '-9 hours') AS finish
      FROM months
    )
    SELECT month,
      count(*) FILTER (WHERE admitted_at >= start AND admitted_at < finish) AS admissions,
      count(*) FILTER (WHERE discharged_at >= start AND discharged_at < finish) AS discharges,
      count(DISTINCT resident_id) FILTER (
        WHERE admitted_at < finish AND (discharged_at IS NULL OR discharged_at >= finish)
      ) AS monthEndResidents
    FROM bounds LEFT JOIN admission ON admitted_at < finish
      AND (discharged_at IS NULL OR discharged_at >= start)
    GROUP BY month ORDER BY month
  `).all({ $year: year });
  return { year: Number(year), rows };
});
