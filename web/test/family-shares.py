"""Verify document access without a staff session against immutable, dated versions."""
import hashlib
import json
import secrets
import uuid
import unittest
from authorization import FacilityServer

hash_text=lambda value:hashlib.sha256(value.encode()).hexdigest()

class FamilyShares(FacilityServer):
    def test_facility_link(self):
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','pc_demo')")
        date=self.db.execute("SELECT date('now','+9 hours')").fetchone()[0]
        expires=self.db.execute("SELECT date('now','+9 hours','+1 day')").fetchone()[0]
        def membership(subject='1',status='승인',scope='월간 제공일 및 식사 제공 내역'):
            args=dict(menu='10-6',date=date,subjectId=subject,requestId=str(uuid.uuid4()),
                      values=dict(account='g-test',relationship='가족',scope=scope,status=status,basis='서면 확인'))
            reply=self.code('manager','workspace.record',**args)[1]
            self.assertEqual('success',reply['status'],reply)
            return reply['result']['id']
        def archive(resident,version):
            raw=dict(resident=dict(name='공개검수',birth_date='1940-01-01'),days=[dict(date='2026-11-14',signer='private',
                note='비공개 간호 메모',source=dict(meals=[dict(serviceCode='meal.lunch',status='provided',actualDiet='일반식'+str(version),performer='staff-1')]))])
            return self.db.execute('INSERT INTO care_month_report(resident_id,month,version,snapshot,reviewer) VALUES (?,?,?,?,?)',
                (resident,'2026-11',version,json.dumps(raw,ensure_ascii=False),'manager')).lastrowid
        one=archive(1,1);archive(1,2)
        other=archive(2,1)
        grant=membership()
        def issue(report=one,scope='meals',until=expires):
            token,proof=secrets.token_hex(32),secrets.token_hex(16)
            args=dict(residentId=1,grantId=grant,reportId=report,expiresOn=until,scope=scope,
                      linkDigest=hash_text(token),proofDigest=hash_text(proof),requestId=str(uuid.uuid4()))
            reply=self.code('manager','family.shareIssue',**args)[1]
            return reply,dict(token=token,proof=proof,requestId=str(uuid.uuid4()))
        def view(body):
            return self.http(None,'/family/document/view','POST',body)
        self.assertEqual('error',issue(other)[0]['status'])
        self.assertEqual('error',issue(until='2000-01-01')[0]['status'])
        issued,body=issue()
        self.assertEqual('success',issued['status'],issued)
        self.assertEqual(403,view({**body,'proof':secrets.token_hex(16)})[0])
        status,opened=view(body)
        self.assertEqual(200,status,opened)
        self.assertEqual(1,opened['version'])
        self.assertEqual('일반식1',opened['days'][0]['meals'][0]['diet'])
        self.assertNotIn('비공개',json.dumps(opened,ensure_ascii=False))
        self.assertNotIn('1940-',json.dumps(opened))
        self.assertEqual((status,opened),view(body))
        query={'from':date,'to':date}
        history=self.code('manager','workspace.list',menu='10-3',**query)[1]['result']['rows']
        self.assertEqual([issued['result']['shareId']],[r['values']['발급 번호'] for r in history])
        self.assertEqual([],self.code('manager','workspace.list',menu='10-9',**query)[1]['result']['rows'])
        share_id=issued['result']['shareId']
        revoked=self.http('manager',f'/api/family-shares/{share_id}/revoke','POST',dict(reason='직원 회수',requestId=str(uuid.uuid4())))
        self.assertEqual(200,revoked[0],revoked)
        self.assertEqual(403,view(body)[0])
        new,second=issue(scope='days')
        self.assertEqual([],view(second)[1]['days'][0]['meals'])
        membership(status='해제')
        self.assertEqual(403,view(second)[0])
        grant=membership(scope='월간 제공일')
        self.assertEqual(403,view(second)[0])  # Re-approval cannot restore an old link.
        self.assertEqual('error',issue(scope='meals')[0]['status'])
        limited,last=issue(scope='days')
        self.assertEqual(200,view(last)[0])
        self.db.execute('UPDATE family_document_share SET expires_at=0 WHERE id=?',(limited['result']['shareId'],))
        self.assertEqual(403,view(last)[0])
        self.assertEqual([],self.db.execute('PRAGMA foreign_key_check').fetchall())

if __name__=='__main__':
    unittest.main()
