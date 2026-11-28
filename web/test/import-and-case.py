import unittest
from urllib import parse,request
from authorization import FacilityServer


class ImportAndCase(FacilityServer):
    def setUp(self):
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','pc_demo')")
        self.i=0

    def call(self,op,actor='manager',ok=True,**fields):
        if op in ('workspace.record','meal.record','migration.preview','migration.confirm'):
            self.i+=1
            fields.setdefault('requestId',f'{self.id()}-{self.i}')
        _,data=self.code(actor,op,**fields)
        self.assertEqual('success' if ok else 'error',data['status'],data)
        return data.get('result')

    def test_candidate_requires_evidence_and_dedup(self):
        date='2026-11-14'
        for at in ('12:01','12:02'):
            self.call('meal.record',actor='meal_staff',admissionId=1,meal='lunch',
                      occurredAt=f'{date}T{at}:00+09:00',status='provided',actualDiet='검수식',
                      actualHelp='부분 도움',intake='half')
        q={'from':date,'to':date,'minimum':2,'residentId':1}
        candidates=self.call('case.candidates',**q)['candidates']
        chosen=next(c for c in candidates if c['rule']=='식사 형태 차이')
        self.assertEqual(2,len(chosen['evidence']))
        self.assertTrue(all(e['actual']=='검수식' for e in chosen['evidence']))
        v=dict(stage='후보 검토',caseKey='반복 식사 검토',evidence='검토',summary='원기록 확인',candidateKey=chosen['key'],
               observedFrom=date,observedTo=date,minimum=2)
        def stage(subject,ok=True):
            return self.call('workspace.record',ok=ok,menu='8-5',date=date,subjectId=subject,values=v)
        stage('2',False)
        stage('1')
        self.assertEqual('후보 검토',next(c for c in self.call('case.candidates',**q)['candidates'] if c['key']==chosen['key'])['stage'])
        stage('1',False)
        self.assertEqual(403,self.http('reader','/api/case-candidates?'+parse.urlencode(q))[0])

    def test_staff_and_master_data_key_mapping(self):
        source='참조 대응 검수'
        def preview(entity,**row):
            return self.call('migration.preview',source=source,entity=entity,rows=[dict(sourceKey='001',**row)])
        def confirm(entity,**row):
            trial=preview(entity,**row)
            self.assertEqual(0,trial['totals']['error'],trial)
            result=self.call('migration.confirm',batchId=trial['batchId'])
            self.assertEqual(entity,result['entity'])
            self.assertEqual(1,preview(entity,**row)['totals']['mapped'])
            return result['rows'][0]['targetId']
        self.assertEqual(1,preview('staff',email='reader@example.test')['totals']['error'])
        self.assertEqual(1,preview('staff',email='reader@example.test',targetId='manager')['totals']['error'])
        staff=confirm('staff',email='unassigned@example.test')
        self.assertTrue(staff.startswith('imported:'))
        self.assertEqual(0,self.db.execute('SELECT count(*) FROM staff_role WHERE staff_id=?',(staff,)).fetchone()[0])
        self.assertEqual(0,self.db.execute('SELECT count(*) FROM session WHERE staff_sub=?',(staff,)).fetchone()[0])

        self.assertEqual(1,preview('institution',name='검수 기관',institutionId='대응검수003')['totals']['error'])
        org=self.call('workspace.record',menu='9-1',date='2026-11-14',values=dict(
            name='검수 기관',institutionId='대응검수003',address='검수 주소',phone='000-0000'))
        self.assertEqual(str(org['id']),confirm('institution',name='검수 기관',institutionId='대응검수003'))
        rate=self.call('workspace.record',menu='9-3',date='2026-11-14',values=dict(
            item='검수 품목',unit='회',category='비급여',amount=500,**{'from':'2026-11-14'},basis='검수'))
        self.assertEqual(str(rate['id']),confirm('item',name='검수 품목',category='비급여',unit='회',**{'from':'2026-11-14'}))
        form_id,form_name,code,version=self.db.execute('SELECT id,title,tool_code,version FROM assessment_template_version ORDER BY id LIMIT 1').fetchone()
        self.assertEqual(1,preview('form',title=form_name,toolCode=code,version=version+1)['totals']['error'])
        self.assertEqual(str(form_id),confirm('form',title=form_name,toolCode=code,version=version))
        self.assertEqual([],self.db.execute('PRAGMA foreign_key_check').fetchall())

    def test_preview_conflicts_and_idempotency(self):
        start=self.db.execute('SELECT count(*) FROM resident').fetchone()[0]
        raw=dict(sourceKey='101',name='이전검수 전용',birthDate='1939-01-01')
        invalid=self.call('migration.preview',source='source',rows=[raw,{**raw,'name':'동일 키'}])
        self.assertEqual(1,invalid['totals']['error'])
        self.call('migration.confirm',ok=False,batchId=invalid['batchId'])
        self.assertEqual(start,self.db.execute('SELECT count(*) FROM resident').fetchone()[0])
        trial=self.call('migration.preview',source='source',rows=[raw])
        self.assertEqual(1,trial['totals']['create'])
        stale=self.call('migration.preview',source='source',rows=[raw])
        result=self.call('migration.confirm',batchId=trial['batchId'])
        self.assertEqual(result,self.call('migration.confirm',batchId=trial['batchId']))
        self.call('migration.confirm',ok=False,batchId=stale['batchId'])
        self.assertEqual(start+1,self.db.execute('SELECT count(*) FROM resident').fetchone()[0])
        self.assertEqual(1,self.call('migration.preview',source='source',rows=[raw])['totals']['mapped'])
        person=self.db.execute('SELECT name,birth_date FROM resident WHERE id=1').fetchone()
        linked=self.call('migration.preview',source='source',rows=[dict(sourceKey='102',name=person[0],birthDate=person[1],targetId=1)])
        self.assertEqual(1,linked['totals']['link'])
        self.call('migration.confirm',batchId=linked['batchId'])
        self.assertEqual(403,self.http('reader','/api/resident-imports/'+str(linked['batchId']))[0])
        page=request.urlopen(request.Request(self.url+'/pc/imports?batch='+str(linked['batchId']),headers={
          'cookie':'session='+self.sessions['manager'],'accept':'text/html'})).read().decode()
        self.assertIn('확정',page)


if __name__=='__main__':
    unittest.main()
