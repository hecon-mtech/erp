import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {db} from '../src/lib/server/db.ts';
import {reviewDischarge} from '../src/lib/server/care/discharge-review.ts';

test('discharge review resolves the open stay and requires an actual discharge time',()=>{
  const cwd=process.cwd(), dir=mkdtempSync(join(tmpdir(),'discharge-review-'));
  try{
    mkdirSync(join(dir,'database'));
    copyFileSync(join(cwd,'database/template.sql'),join(dir,'database/template.sql'));
    process.chdir(dir);
    db().exec("INSERT INTO resident VALUES(4,'입소예시','1940-01-01'),(5,'미입소예시','1940-01-01'); INSERT INTO admission VALUES(5,4,100,NULL)");
    assert.match(reviewDischarge({admissionId:5},'수급자 5번 퇴소').message,/입소 건이 없습니다/);
    assert.match(reviewDischarge({admissionId:5},'5번 퇴소').message,/수급자 번호인가요/);
    const fields={residentId:4,dischargedAt:'2026-11-28T00:00:00+09:00'};
    const partial=reviewDischarge(fields,'2026/11/28');
    assert.deepEqual(partial.missing,['dischargedAt']);
    assert.equal(fields.dischargedAt,'2026-11-28');
    const ready=reviewDischarge({...fields},'오후 2시',fields);
    assert.deepEqual(ready.missing,[]);
    assert.match(ready.message,/수급자 4번 · 입소 건 5번/);
    assert.match(ready.message,/14:00:00/);
    assert.equal(db().prepare('SELECT discharged_at FROM admission WHERE id=5').get()?.discharged_at,null);
  }finally{process.chdir(cwd);rmSync(dir,{recursive:true,force:true});}
});
