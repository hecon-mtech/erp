import {db} from '../db.ts';

export function mealStaff(actor:string){
  const store=db();
  const permissions=new Set(store.prepare(`SELECT p.permission FROM staff_role s JOIN role_permission p ON p.role=s.role WHERE s.staff_id=?`).all(actor).map(r=>r.permission));
  const proxy=permissions.has('care.proxy')&&permissions.has('meal.write');
  const choices=proxy?store.prepare('SELECT google_sub AS id,email FROM staff WHERE google_sub!=? ORDER BY email,google_sub')
    .all(actor).map(s=>({id:String(s.id),email:String(s.email)})):[];
  return {actor,choices,canRecord:permissions.has('meal.write'),canCorrect:permissions.has('meal.write')&&permissions.has('care.correct')};
}
