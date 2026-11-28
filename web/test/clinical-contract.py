"""Exercise admission evidence, assessment entry pages and source-derived clinical reports."""
from urllib import parse, request
import itertools
import unittest

from authorization import FacilityServer

DATE='2026-11-14'


class Clinical(FacilityServer):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.db.executemany("INSERT INTO staff_role VALUES('meal_staff',?)",
                           [('admissions_clerk',),('pc_demo',)])
        cls.keys=itertools.count()

    def key(self): return 'clinical-'+str(next(self.keys))

    def query(self,op,**fields):
        status,reply=self.code('meal_staff',op,**fields)
        self.assertEqual((200,'success'),(status,reply['status']),reply)
        return reply['result']

    def submit(self,op,**fields): return self.query(op,requestId=self.key(),**fields)

    def page(self,path,fields=None):
        data=parse.urlencode(fields).encode() if fields is not None else None
        return request.urlopen(request.Request(self.url+path,data=data,headers={
            'cookie':'session='+self.sessions['meal_staff'],'origin':self.url,'accept':'text/html'})).read().decode()

    def test_file_controls(self):
        def make(kind,metadata,**args):
            return self.submit('admissionFiles.create',residentId=1,kind=kind,metadata=metadata,
                occurredOn=DATE,evidence='원본 대조',**args)
        def advance(doc,stage,**args):
            return self.submit('admissionFiles.advance',fileId=doc['fileId'],expectedRevision=doc['revision'],
                stage=stage,occurredOn=DATE,evidence='직원 확인',**args)
        def bad(doc,stage,**args):
            answer=self.code('meal_staff','admissionFiles.advance',fileId=doc['fileId'],expectedRevision=doc['revision'],
                stage=stage,occurredOn=DATE,evidence='직원 확인',requestId=self.key(),**args)[1]
            self.assertEqual('error',answer['status'])
        make('eligibility',dict(document='장기요양인정서',issuedOn=DATE,**{'from':DATE,'until':'2027-11-14'},service='시설급여',finding='원본 확인'))
        make('guardian',dict(name='예시 보호자',relation='자녀',contact='방문',disclosure='승인',scope='월간 기록지'))
        details={'from':DATE,'until':'2029-11-14','fee':'검수 수가 v1','consents':'확인 항목','template':'계약 v1'}
        result=self.code('meal_staff','admissionFiles.create',residentId=1,kind='contract',metadata=details,
                         occurredOn=DATE,evidence='근거',requestId=self.key())[1]
        self.assertEqual('error',result['status'])
        details['exception']='기간 불일치 검토'
        contract=make('contract',details)
        bad(contract,'confirmed')
        explained=advance(contract,'explained')
        bad(contract,'signed')
        signed=advance(explained,'signed')
        confirmed=advance(signed,'confirmed')
        revised=make('contract',{**details,'fee':'검수 수가 v2'},predecessorId=confirmed['fileId'],note='요금 변경')
        self.assertEqual('draft',revised['stage'])
        external=make('external',dict(task='입소 보고',agency='검수 기관',due=DATE,method='방문'))
        bad(external,'received')
        submitted=advance(external,'submitted')
        bad(submitted,'returned')
        returned=advance(submitted,'returned',note='보완 필요')
        submitted=advance(returned,'submitted')
        blank=self.code('meal_staff','admissionFiles.advance',fileId=submitted['fileId'],expectedRevision=submitted['revision'],
                        stage='received',occurredOn=DATE,evidence='',requestId=self.key())[1]
        self.assertEqual('needs_input',blank['status'])
        advanced=advance(submitted,'received')
        self.assertEqual('received',advanced['stage'])
        plan=make('plan_explanation',dict(recipient='보호자',scope='서비스 계획'),admissionId=1,planVersionId=1)
        advance(advance(plan,'explained'),'consented')
        report=self.query('assessment.halfYearStatus',year=2026,half=2,residentId=1)
        self.assertEqual('consented',next(r for r in report['rows'] if r['admissionId']==1)['items']['explanation']['status'])
        http=self.http('meal_staff','/api/residents/1/files')
        self.assertEqual((200,self.query('admissionFiles.list',residentId=1)),http)
        self.assertEqual(403,self.http('reader','/api/residents/1/files')[0])
        self.assertIn('요금 변경',self.page('/pc/1-1/files?residentId=1&fileId='+str(revised['fileId'])))
        page=self.page('/pc/1-1/files',dict(action='start',residentId=1,kind='guardian',name='검수보호자',
            relation='가족',contact='방문',disclosure='미동의',scope='본인만',occurredOn=DATE,evidence='PC 직접 확인',requestId=self.key()))
        self.assertIn('PC 직접 확인',page)

    def test_assessment_pages(self):
        create=dict(action='create',admissionId='1',templateVersionId='1000006',date=DATE,requestId=self.key())
        self.assertIn('문항 저장', self.page('/pc/1-3/edit',create))
        key=self.db.execute('SELECT max(id) FROM assessment WHERE admission_id=1 AND template_id=1000006').fetchone()[0]
        def edit(action,rev,**more):return self.page('/pc/1-3/edit?assessmentId='+str(key),dict(
            action=action,revision=rev,assessmentId=key,date=DATE,requestId=self.key(),**more))
        self.assertIn('관찰 입력 검수',edit('answer',1,itemCode='observation',answer='관찰 입력 검수',rawScore='2.5'))
        completed=edit('complete',2)
        self.assertIn('완료',completed)
        self.assertIn('원점수 2.5',completed)
        status=self.query('assessment.halfYearStatus',year=2026,half=2,residentId=1)
        self.assertEqual('complete',next(r for r in status['rows'] if r['admissionId']==1)['items']['pressure_injury']['status'])
        pressure_page=self.page('/pc/3-4?date='+DATE)
        self.assertIn('assessmentId='+str(key),pressure_page)
        summary=self.page('/pc/1-2?date='+DATE)
        self.assertIn('planId=2',summary)
        self.assertIn('급여제공계획 2차',self.page('/pc/1-3/edit?admissionId=1&mode=plan&planId=2&date='+DATE))
        self.assertIn('입소·등급·생활실',self.page('/pc/1-1/history?residentId=1'))
        self.assertEqual((200,self.query('residents.history',residentId=1)),self.http('meal_staff','/api/residents/1/history'))

    def test_approved_versions(self):
        item=dict(itemCode='review',domain='시설 확인',prompt='이전 문항',valueType='text',requiredRole='assessor',required=True)
        f=dict(type='basic',category='fall',toolCode='FACILITY_CHECK',title='시설 검수용',authority='검수 위원회',sourceRef='승인 1호',
               approvedOn='2026-10-01',effectiveOn='2026-10-02',expectedPreviousVersion=0,items=[item])
        denied=self.http('reader','/api/assessment-templates','POST',{**f,'requestId':self.key()})
        self.assertEqual(403,denied[0])
        first=self.submit('forms.install',**f);a=first['templateVersionId']
        base=dict(admissionId=1,templateVersionId=a,assessedOn='2026-10-04')
        result=self.code('meal_staff','assessment.create',requestId=self.key(),**base)[1]
        self.assertEqual('error',result['status']) # permission alone cannot satisfy the item role
        actor='assessor'
        created=self.code(actor,'assessment.create',requestId=self.key(),**base)[1]['result']
        self.code(actor,'assessment.answer',assessmentId=created['assessmentId'],expectedRevision=1,
                  answers=[dict(itemCode='review',value='기존 평가')],requestId=self.key())
        self.code(actor,'assessment.complete',assessmentId=created['assessmentId'],expectedRevision=2,requestId=self.key())
        changed=dict(item, prompt='개정 문항')
        page=self.page('/pc/1-3/forms',dict(
          toolCode='FACILITY_CHECK',type='basic',category='fall',previousVersion=1,title='시설 검수용 개정',
          authority='검수 위원회',sourceRef='승인 2호',approvedOn='2026-10-10',effectiveOn='2026-10-12',
          itemCode=changed['itemCode'],domain=changed['domain'],prompt=changed['prompt'],valueType='text',
          requiredRole='assessor',required='yes',requestId=self.key()))
        self.assertIn('승인 2호',page)
        second=self.db.execute("SELECT id FROM assessment_template_version WHERE tool_code='FACILITY_CHECK' AND version=2").fetchone()[0]
        self.assertEqual(first['templateVersionId'],self.query('forms.get',templateVersionId=second)['approval']['previousTemplateId'])
        self.assertEqual('이전 문항',self.query('forms.get',templateVersionId=a)['items'][0]['prompt'])
        self.assertEqual(a,self.query('assessment.get',assessmentId=created['assessmentId'])['template_id'])
        self.assertEqual('기존 평가',self.query('assessment.get',assessmentId=created['assessmentId'])['answers'][0]['value'])
        for tmpl,when in ((second,'2026-10-11'),(a,'2026-10-12')):
            reply=self.code(actor,'assessment.create',admissionId=1,templateVersionId=tmpl,assessedOn=when,requestId=self.key())[1]
            self.assertEqual('error',reply['status'])
        self.assertEqual('success',self.code(actor,'assessment.create',admissionId=1,templateVersionId=second,assessedOn='2026-10-12',requestId=self.key())[1]['status'])
        for items in ([item,item],[{**item,'requiredRole':'viewer'}]):
            reply=self.code('meal_staff','forms.install',**{**f,'toolCode':'INVALID_CHECK','items':items},requestId=self.key())[1]
            self.assertEqual('error',reply['status'])
        self.assertEqual(0,self.db.execute("SELECT count(*) FROM assessment_template_version WHERE tool_code='INVALID_CHECK'").fetchone()[0])

    def test_plan_pc(self):
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('meal_staff','plan_manager')")
        path='/pc/1-3/edit?admissionId=1&mode=plan&date='+DATE
        fields=dict(admissionId='1',date=DATE)
        page=self.page(path, {**fields,'action':'plan-create','previousVersionId':'2','changeReason':'새 적용 기간',
            'effectiveFrom':'2027-01-01','assessmentIds':'1','requestId':self.key()})
        self.assertIn('서비스 항목 추가',page)
        plan=self.db.execute('SELECT max(id) FROM care_plan_version').fetchone()[0]
        self.page(path,{**fields,'action':'plan-append','planId':plan,'revision':'1','serviceCode':'meal.lunch',
            'assistanceLevel':'도움','frequency':'매일','scheduledTime':'12:00','count':'1','responsibleRole':'care_worker',
            'plannedDiet':'일반식','requestId':self.key()})
        self.page(path,{**fields,'action':'plan-confirm','planId':plan,'revision':'2','reviewPeriod':'on','requestId':self.key()})
        result=self.query('plan.get',planVersionId=plan)
        self.assertEqual(('confirmed','일반식'),(result['status'],result['items'][0]['planned_diet']))

    def test_clinical_projections(self):
        def record(menu,v):return self.submit('workspace.record',menu=menu,date=DATE,subjectId='1',values=v)
        def rows(menu):
            args={'from':DATE,'to':DATE,'subjectId':'1'}
            r=self.query('workspace.list',menu=menu,**args)
            self.assertEqual((200,r),self.http('meal_staff','/api/pc-workspaces/'+menu+'/records?'+parse.urlencode(args)))
            return r['rows']
        raw=dict(time='13:00',outcome='제공',detail='원기록')
        drug=record('3-1',{**raw,'kind':'투약','value':'1','unit':'정'})
        refusal=record('3-1',{**raw,'kind':'투약','outcome':'미제공','reason':'거부'})
        doctor=record('3-1',{**raw,'kind':'외부 진료','provider':'검수 기관'})
        skin=record('3-1',{**raw,'kind':'욕창 간호'})
        self.assertEqual({drug['id']},{r['id'] for r in rows('3-9')})
        self.assertEqual({doctor['id']},{r['id'] for r in rows('3-8')})
        self.assertEqual({skin['id']},{r['id'] for r in rows('3-7')})
        self.assertNotIn(refusal['id'],{r['id'] for r in rows('3-6')})
        regular=record('2-1',dict(time='18:00',service='체위변경',outcome='제공',count=2,observation='확인'))
        record('2-1',dict(time='19:00',service='체위변경',outcome='미제공',count=0,reason='거부'))
        self.assertEqual(2,next(r for r in rows('2-10') if r['values']['구분']=='체위변경')['values']['횟수'])
        self.assertIn(regular['id'],{r['id'] for r in rows('2-1-3')})
        self.submit('meal.record',admissionId=1,meal='lunch',occurredAt=DATE+'T12:01:00+09:00',status='provided',
                    actualDiet='검수식',actualHelp='부분 도움',intake='full',observation='검수 관찰')
        actual=[r for r in rows('2-9') if r['code']=='2-1-1']
        self.assertIn('검수식',[r['values'].get('actualDiet') for r in actual])
        self.assertEqual(len(actual),len({r['id'] for r in actual}))
        reg=record('1-1-1',dict(stage='접수',contact='대면',note='검수'))
        record('1-1-1',dict(stage='철회',contact='대면',note='검수',reason='본인 철회',applicationId=reg['id']))
        invalid=self.code('meal_staff','workspace.record',menu='1-1-1',date=DATE,subjectId='1',requestId=self.key(),
            values=dict(stage='상담',contact='대면',note='다시 상담',applicationId=reg['id']))[1]
        self.assertEqual('error',invalid['status'])


if __name__=='__main__':unittest.main()
