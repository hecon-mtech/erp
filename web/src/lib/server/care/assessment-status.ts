import { db } from '../db.ts';
import { id, invalid } from './input.ts';

const categories = ['fall', 'pressure_injury', 'cognition', 'needs', 'outcome', 'plan', 'explanation'] as const;
type Entry = { status: string; source: string | null; date: string | null };

export function assessmentStatus(params: URLSearchParams) {
  const year = params.get('year');
  const half = params.get('half');
  if (!year || !/^[1-9]\d{3}$/.test(year)) invalid('year');
  if (half !== '1' && half !== '2') invalid('half');
  const category=params.get('category'), missing=params.get('missingOnly');
  if(category!==null && !categories.some(c=>c===category))invalid('category');
  if(missing!==null && missing!=='true' && missing!=='false')invalid('missingOnly');
  const resident = params.has('residentId') ? id(params.get('residentId')!) : null;
  const start = year + (half === '1' ? '-01-01' : '-07-01');
  const end = year + (half === '1' ? '-06-30' : '-12-31');

  // One read snapshot across stays, assessments and plans. Count records written for the
  // selected half by assessment date or plan start date, including drafts.
  const records = db().prepare(`
    WITH stays AS (
      SELECT a.id AS admissionId,r.id AS residentId,r.name
      FROM admission a JOIN resident r ON r.id=a.resident_id
      WHERE ($resident IS NULL OR r.id=$resident)
        AND a.admitted_at < unixepoch($end || 'T00:00:00+09:00') + 86400
        AND (a.discharged_at IS NULL OR a.discharged_at > unixepoch($start || 'T00:00:00+09:00'))
    ), entries AS (
      SELECT a.admission_id,a.id,a.assessed_on AS date,a.status,
        CASE WHEN t.assessment_type='basic' THEN c.category ELSE t.assessment_type END AS category
      FROM assessment a JOIN stays s ON s.admissionId=a.admission_id
      JOIN assessment_template_version t ON t.id=a.template_id
      LEFT JOIN basic_assessment_category c ON c.template_id=t.id
      WHERE a.assessed_on BETWEEN $start AND $end AND (c.category IS NOT NULL OR t.assessment_type IN ('needs','outcome'))
      UNION ALL
      SELECT p.admission_id,p.id,p.effective_from,p.status,'plan'
      FROM care_plan_version p JOIN stays s ON s.admissionId=p.admission_id WHERE p.effective_from BETWEEN $start AND $end
      UNION ALL
      SELECT f.admission_id, f.id,e.occurred_on, e.stage,'explanation'
      FROM admission_file f JOIN stays s ON s.admissionId=f.admission_id
      JOIN admission_file_event e ON e.file_id=f.id
      WHERE f.kind='plan_explanation' AND e.occurred_on BETWEEN $start AND $end
        AND NOT EXISTS(SELECT 1 FROM admission_file_event later WHERE later.file_id=f.id
          AND later.occurred_on <= $end AND later.revision>e.revision)
        AND NOT EXISTS(SELECT 1 FROM admission_file replacement JOIN admission_file_event first
          ON first.file_id=replacement.id AND first.revision=1 WHERE replacement.predecessor_id=f.id AND first.occurred_on <= $end)
    ), ranked AS (
      SELECT *, row_number() OVER(PARTITION BY admission_id,category ORDER BY date DESC,id DESC) AS rank FROM entries
    )
    SELECT s.*,r.category,r.id,r.date,r.status FROM stays s
    LEFT JOIN ranked r ON r.admission_id=s.admissionId AND r.rank=1
    ORDER BY s.name,s.residentId,s.admissionId
  `).all({ $resident: resident, $start: start, $end: end });
  const rows = new Map<number, { admissionId: number; residentId: number; name: string; items: Record<string, Entry> }>();
  for (const record of records) {
    const admissionId = Number(record.admissionId);
    let row = rows.get(admissionId);
    if (!row) {
      const items = Object.fromEntries(categories.map(key => [key, {status:'not_recorded', source:null, date:null}]));
      row = {admissionId, residentId:Number(record.residentId), name:String(record.name), items};
      rows.set(admissionId,row);
    }
    if (record.category) {
      const category = String(record.category);
      const source = category==='explanation' ? '/pc/1-1/files?residentId='+row.residentId+'&fileId='+record.id
        : category==='plan'?'/api/care-plans/'+record.id:'/api/assessments/'+record.id;
      row.items[category] = {status:String(record.status), date:String(record.date), source};
    }
  }
  const selected=[...rows.values()].flatMap(row=>{
    const items=Object.fromEntries(Object.entries(row.items).filter(([key,item])=>
      (!category || key===category) && (missing!=='true' || item.status==='not_recorded')));
    return Object.keys(items).length?[{...row,items}]:[];
  });
  return {year:Number(year),half:Number(half),start,end,rows:selected};
}
