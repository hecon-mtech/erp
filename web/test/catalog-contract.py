"""Exercise every registered operation via the web Code Mode endpoint and a disposable DB."""
import json
import unittest

from authorization import FacilityServer, WEB


class CatalogContract(FacilityServer):
    def test_resident_lifecycle(self):
        catalog = {op['operation']: op for op in json.loads((WEB/'codemode/operations.json').read_text())}
        checked = set()
        request_number = 0
        self.db.execute("INSERT INTO staff_role VALUES ('meal_staff','admissions_clerk')")
        self.db.execute("DELETE FROM staff_role WHERE staff_id='planner2'")

        def call(op, actor='reader', **args):
            nonlocal request_number
            write = 'requestId' in catalog[op]['required']
            if write:
                request_number += 1
                args['requestId'] = f'contract-{op}-{request_number}'
            denied, error = self.code('planner2', op, **args)
            self.assertEqual((403, 'permission_denied'), (denied, error['error']['code']))
            status, answer = self.code(actor, op, **args)
            self.assertEqual((200, op, 'success'), (status, answer['operation'], answer['status']), answer)
            if write:
                self.assertEqual((status, answer), self.code(actor, op, **args))
            checked.add(op)
            return answer['result']

        date = '2026-11-14'
        def at(time):
            return date+'T'+time+':00+09:00'

        baseline = call('admissions.monthlyStatistics',year=2026)['rows']
        self.assertEqual(list(range(1,13)),[r['month'] for r in baseline])
        resident = call('register', 'meal_staff', name='검수대상', birthDate='1940-04-02')['residentId']
        self.assertEqual(('검수대상','1940-04-02'), self.db.execute(
            'SELECT name,birth_date FROM resident WHERE id=?',(resident,)).fetchone())
        stay = call('admit','meal_staff',residentId=resident,admittedAt=at('08:00'))['admissionId']
        call('changeGrade','meal_staff',residentId=resident,effectiveOn=date,validUntil=date,grade='2')
        call('moveRoom','meal_staff',admissionId=stay,effectiveAt=at('09:00'),roomName='301호')
        profile=call('evidence.profile','meal_staff',residentId=resident)
        self.assertEqual((resident,'검수대상',date), (profile['residentId'],profile['name'],profile['stays'][0]['admittedOn']))
        self.assertEqual(f'/api/residents/{resident}/evidence/qr',profile['qrPath'])
        self.assertIsNone(call('evidence.profile','reader',residentId=resident)['qrPath'])
        self.assertEqual([],call('evidence.photos','reader',residentId=resident)['photos'])
        qr=call('evidence.captureQr','meal_staff',residentId=resident)
        self.assertEqual(profile['qrPath'],qr['qrPath'])
        self.assertEqual(403,self.code('reader','evidence.captureQr',residentId=resident)[0])
        listed = call('residents.list',at=at('09:00'))['residents']
        row = call('residents.get',residentId=resident,at=at('09:00'))
        self.assertIn(row, listed)
        self.assertEqual((stay,'admitted','2','301호'),tuple(row[k] for k in ('admissionId','status','grade','roomName')))
        self.assertIsNone(call('residents.get',residentId=resident,at=at('08:59'))['roomName'])

        consult = call('consultation.record','assessor',residentId=resident,occurredAt=at('10:00'),
                       participant='guardian',summary='보호자 상담',followUp='다음 상담 예약')
        visits = call('consultation.list','assessor',date=date)['rows']
        self.assertIn((consult['consultationId'],'보호자 상담','다음 상담 예약'),[(r['id'],r['summary'],r['followUp']) for r in visits])
        self.assertEqual(403,self.http('reader','/api/consultations?date='+date)[0])
        self.assertEqual([],call('consultation.list','assessor',date='2026-11-15')['rows'])

        self.db.execute("INSERT INTO staff_role VALUES ('meal_staff','pc_demo')")
        menus=call('workspace.schema','meal_staff',search='체중')['menus']
        self.assertIn('3-1-2',[m['code'] for m in menus])
        weight=call('workspace.record','meal_staff',menu='3-1-2',date=date,subjectId=str(resident),
                    values=dict(weight=55,time='10:00'))
        self.assertIn(weight['id'],[r['id'] for r in call('workspace.list','meal_staff',menu='3-1-2',
                      **{'from':date,'to':date})['rows']])
        changes=call('workspace.corrections','meal_staff',menu='3-1-2',recordId=weight['id'])
        correction=call('workspace.correct','meal_staff',menu='3-1-2',recordId=weight['id'],expectedRevision=changes['revision'],
                        reason='측정 원본 대조',values=dict(weight=54,time='10:00'))
        self.assertEqual(2,correction['revision'])
        self.assertEqual(55,call('workspace.corrections','meal_staff',menu='3-1-2',recordId=weight['id'])['history'][0]['prior']['weight'])
        installed=call('forms.install','meal_staff',toolCode='contract-fixture',title='검수 전용 양식',type='needs',
                     expectedPreviousVersion=0,approvedOn=date,effectiveOn=date,authority='검수자',sourceRef='가상 양식 1',
                     items=[dict(itemCode='item',domain='관찰',prompt='검수 내용',valueType='text',requiredRole='care_worker',required=True)])
        self.assertTrue(installed)
        templates = call('forms.list')
        form_id = 1000005  # Shared fictional fall assessment.
        self.assertIn(form_id,[r['id'] for r in templates])
        form = call('forms.get',templateVersionId=form_id)
        self.assertEqual((form_id,'observation'),(form['id'],form['items'][0]['item_code']))
        self.assertEqual([],call('assessment.list',admissionId=stay,type='basic'))
        assessment = call('assessment.create','assessor',admissionId=stay,templateVersionId=form_id,assessedOn=date)['assessmentId']
        draft = call('assessment.get',assessmentId=assessment)
        self.assertEqual(['observation'],[r['item_code'] for r in draft['missing']])
        failed = self.code('assessor','assessment.complete',assessmentId=assessment,expectedRevision=1,requestId='missing-answer')[1]
        self.assertEqual('error',failed['status'])
        answered = call('assessment.answer','assessor',assessmentId=assessment,expectedRevision=1,
                        answers=[dict(itemCode='observation',value='검수 관찰')])
        done = call('assessment.complete','assessor',assessmentId=assessment,expectedRevision=answered['revision'])
        self.assertEqual(('complete','assessor','검수 관찰'),(done['status'],done['completed_by'],done['answers'][0]['value']))
        self.assertEqual([assessment],[r['id'] for r in call('assessment.list',admissionId=stay,type='basic')])

        plan = call('plan.create','editor',admissionId=stay,effectiveFrom=date,assessmentIds=[assessment])['planVersionId']
        item = dict(serviceCode='meal.lunch',assistanceLevel='부분 도움',frequency='매일',count=1,
                    scheduledTime='12:00',responsibleRole='care_worker',plannedDiet='일반식')
        edited = call('plan.edit','editor',planVersionId=plan,expectedRevision=1,items=[item])
        self.assertEqual('일반식',edited['items'][0]['planned_diet'])
        call('plan.confirm','manager',planVersionId=plan,expectedRevision=edited['revision'],reviewPeriod=True)
        self.assertEqual('confirmed',call('plan.get',planVersionId=plan)['status'])
        self.assertEqual(plan,call('plan.effective',admissionId=stay,date=date)['plan']['id'])
        stats = call('assessment.halfYearStatus',residentId=resident,year=2026,half=2)['rows']
        self.assertEqual([stay],[r['admissionId'] for r in stats])
        self.assertEqual(('complete','confirmed'),tuple(stats[0]['items'][k]['status'] for k in ('fall','plan')))
        self.assertEqual([],call('assessment.halfYearStatus',residentId=resident,year=2026,half=1)['rows'])
        missing=call('assessment.halfYearStatus',residentId=resident,year=2026,half=2,missingOnly=True)['rows']
        self.assertNotIn('fall',missing[0]['items'])
        self.assertTrue(all(item['status']=='not_recorded' for item in missing[0]['items'].values()))
        pressure=call('assessment.halfYearStatus',residentId=resident,year=2026,half=2,category='pressure_injury')['rows']
        self.assertEqual({'pressure_injury'},set(pressure[0]['items']))

        meal = call('meal.record','meal_staff',admissionId=stay,meal='lunch',occurredAt=at('12:20'),
                    status='provided',actualDiet='다진식',actualHelp='부분 도움',intake='half')['mealId']
        actual = call('meal.list',admissionId=stay,date=date)['meals']
        self.assertEqual([(meal,plan,'일반식','다진식','half')],[
            tuple(r[k] for k in ('id','planVersionId','plannedDiet','actualDiet','intake')) for r in actual])
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','pc_demo')")
        candidates = call('case.candidates','manager',**{'from':date,'to':date,'minimum':1,'residentId':resident})
        self.assertTrue(any(g['rule']=='식사 형태 차이' for g in candidates['candidates']))
        sample=dict(sourceKey='catalog-1',name='이전검수',birthDate='1940-01-02')
        trial=call('migration.preview','manager',source='계약검수',rows=[sample])
        batch=trial['batchId']
        self.assertEqual(1,trial['totals']['create'])
        self.assertEqual('preview',call('migration.get','manager',batchId=batch)['status'])
        self.assertEqual('confirmed',call('migration.confirm','manager',batchId=batch)['status'])

        dash=call('facility.dashboard','manager',date=date)
        self.assertTrue(dash)
        before=call('admissions.get',admissionId=stay,at=at('07:59'))
        self.assertEqual((stay,resident,'입소 시각 전'),(before['admissionId'],before['residentId'],before['status']))
        self.assertEqual('입소 중',call('admissions.get',admissionId=stay,at=at('08:00'))['status'])
        history=call('residents.history',residentId=resident)
        self.assertTrue(history)
        evidence=call('admissionFiles.create','meal_staff',residentId=resident,kind='external',occurredOn=date,
                      evidence='시연 원본',metadata=dict(task='입소 보고',agency='검수 기관',due=date,method='방문'))
        call('admissionFiles.advance','meal_staff',fileId=evidence['fileId'],expectedRevision=1,stage='submitted',
             occurredOn=date,evidence='수동 제출 증빙')
        self.assertTrue(call('admissionFiles.list','meal_staff',residentId=resident))
        call('admission.schedule','meal_staff',residentId=resident,kind='discharge',scheduledOn='2026-12-10',action='create')
        group = dict(residents=[dict(residentId=resident)],dates=dict(mode='dates',values=[date]),meals=['lunch'])
        compared = call('meal.compare',groups=[group])['items']
        self.assertEqual([meal],[r['id'] for r in compared[0]['stays'][0]['records']])

        def through(end,view='actual'):
            scope={**group,'dates':{'mode':'until','to':end}}
            return call('meal.compare',groups=[scope],view=view)
        self.assertIsNone(through(at('12:19'))['items'][0]['date'])
        self.assertEqual([meal],[r['id'] for r in through(at('12:20'))['items'][0]['stays'][0]['records']])
        self.assertEqual(date,through(date)['items'][0]['date'])
        self.assertFalse(through(at('12:19'),'eaters')['eaters'])
        self.assertEqual(resident,through(at('12:20'),'eaters')['eaters'][0]['residentId'])

        call('meal.correct','meal_staff',mealId=meal,expectedRevision=1,
             actual=dict(status='provided',actualDiet='다진식',actualHelp='부분 도움',intake='half',observation='추가 관찰',performer='meal_staff'),
             reason='원본 관찰 추가',)
        self.assertTrue(call('meal.corrections',mealId=meal))

        options=call('meal.batchOptions',date=date,meal='lunch')['options']
        selected=next(o for o in options if o['admissionId']==stay)
        call('meal.recordBatch','meal_staff',date=date,meal='lunch',entries=[dict(admissionId=stay,
             planItemId=selected['planItemId'],occurredAt=at('12:40'),status='not_provided',reason='추가 제공 거부')])
        self.assertEqual([meal],[r['id'] for r in through(at('12:20'))['items'][0]['stays'][0]['records']])
        outing = call('outing.depart','meal_staff',admissionId=stay,kind='outing',departedAt=at('13:00'))['outingId']
        self.assertEqual('error',self.code('meal_staff','discharge',admissionId=stay,dischargedAt=at('18:00'),requestId='still-out')[1]['status'])
        self.assertEqual('error',self.code('meal_staff','outing.return',outingId=outing,returnedAt=at('12:59'),requestId='early-return')[1]['status'])
        call('outing.return','meal_staff',outingId=outing,returnedAt=at('14:00'))
        self.assertIn(outing,[r['outingId'] for r in call('outing.list',date=date)['rows']])
        self.assertEqual([],call('outing.list',date='2026-11-15')['rows'])
        call('discharge','meal_staff',admissionId=stay,dischargedAt=at('18:00'))
        self.assertEqual('admitted',call('residents.get',residentId=resident,at=at('17:59'))['status'])
        self.assertEqual('discharged',call('residents.get',residentId=resident,at=at('18:00'))['status'])
        self.assertIsNone(call('residents.get',residentId=resident,at='2026-11-15T00:00:00+09:00')['grade'])
        rejected = self.code('meal_staff','moveRoom',admissionId=stay,effectiveAt=at('18:00'),
                             roomName='302호',requestId='move-at-discharge')[1]
        self.assertEqual('error',rejected['status'])
        today=call('review.day','meal_staff',residentId=resident,date=date)
        note=call('review.noteDraft','meal_staff',residentId=resident,date=date)
        self.assertEqual(today['fingerprint'],note['fingerprint'])
        entry=call('review.confirmDay','meal_staff',residentId=resident,date=date,expectedVersion='0',
                   fingerprint=today['fingerprint'],confirmed=True,note='검수 완료')
        self.assertEqual(1,entry['version'])
        month=call('review.month','manager',residentId=resident,month='2026-11')
        self.assertEqual(['확인'],[d['status'] for d in month['days']])
        report=call('review.closeMonth','manager',residentId=resident,month='2026-11',
                    expectedVersion='0',fingerprint=month['fingerprint'])
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','pc_family')")
        grant=call('workspace.record','manager',menu='10-6',date=date,subjectId=str(resident),
                   values=dict(account='family-contract',relationship='가족',status='승인',scope='월간 제공일',basis='현장 승인'))['id']
        shared=call('family.shareIssue','manager',residentId=resident,grantId=grant,reportId=report['reportId'],
                    scope='days',expiresOn='2099-01-01',linkDigest='a'*64,proofDigest='b'*64)
        call('family.shareRevoke','manager',shareId=shared['shareId'],reason='검수 종료')
        archive=call('review.archive','manager',reportId=report['reportId'])
        self.assertEqual('검수 완료',archive['snapshot']['days'][0]['note'])
        call('review.delivery','manager',reportId=report['reportId'],recipient='보호자',date=date,evidence='수령 확인서 1')
        self.assertEqual(1,len(call('review.archive','manager',reportId=report['reportId'])['deliveries']))
        second = call('admit','meal_staff',residentId=resident,admittedAt='2026-11-15T09:00:00+09:00')['admissionId']
        stats = call('admissions.monthlyStatistics',year=2026)['rows']
        for field, delta in [('admissions',2),('discharges',1),('monthEndResidents',1)]:
            self.assertEqual(baseline[10][field]+delta,stats[10][field])
        self.assertNotEqual(stay,second)
        self.assertEqual(second,call('residents.get',residentId=resident,at='2026-11-15T09:00:00+09:00')['admissionId'])
        self.assertEqual([],self.db.execute('PRAGMA foreign_key_check').fetchall())
        self.assertEqual(set(catalog),checked)
        print(f'Code Mode catalogue coverage: {len(checked)}/{len(catalog)} operations')


if __name__ == '__main__':
    unittest.main()
