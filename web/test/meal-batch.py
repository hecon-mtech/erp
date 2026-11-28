"""Exercise meal selection, exact plan identity, all-or-nothing storage and the PC form."""
import itertools
import unittest
from urllib import parse,request
from authorization import FacilityServer

DATE='2026-11-14'

class BulkMeals(FacilityServer):
    def test_batch(self):
        counter=itertools.count()
        self.db.executemany("INSERT INTO staff_role VALUES ('meal_staff',?)",[('admissions_clerk',),('plan_manager',)])
        def call(op,**args):
            status,body=self.code('meal_staff',op,**args)
            self.assertEqual((200,'success'),(status,body['status']),body)
            return body['result']
        def write(op,**args): return call(op,requestId='fixture-'+str(next(counter)),**args)
        resident=write('register',name='통합검수',birthDate='1938-01-01')['residentId']
        stay=write('admit',residentId=resident,admittedAt=DATE+'T08:00:00+09:00')['admissionId']
        assessment=write('assessment.create',admissionId=stay,templateVersionId=1000005,assessedOn=DATE)['assessmentId']
        write('assessment.answer',assessmentId=assessment,expectedRevision=1,answers=[dict(itemCode='observation',value='확인')])
        write('assessment.complete',assessmentId=assessment,expectedRevision=2)
        plan=write('plan.create',admissionId=stay,effectiveFrom=DATE,assessmentIds=[assessment])['planVersionId']
        item=dict(serviceCode='meal.lunch',assistanceLevel='부분 도움',count=1,frequency='매일',responsibleRole='care_worker',plannedDiet='일반식')
        write('plan.edit',planVersionId=plan,expectedRevision=1,items=[dict(item,scheduledTime='12:00'),dict(item,scheduledTime='12:30')])
        write('plan.confirm',planVersionId=plan,expectedRevision=2,reviewPeriod=True)
        path='/api/meal-batch'
        query=dict(date=DATE,meal='lunch')
        choices=call('meal.batchOptions',**query)
        self.assertEqual((200,choices),self.http('meal_staff',path+'?'+parse.urlencode(query)))
        originals=[o for o in choices['options'] if o['residentId']==1]
        added=[o for o in choices['options'] if o['residentId']==resident]
        self.assertEqual(['12:00','12:30'],[o['scheduledTime'] for o in added])
        targets=[originals[0],added[1]]
        entries=[dict(admissionId=o['admissionId'],planItemId=o['planItemId'],occurredAt=DATE+'T12:35:00+09:00',
            actualDiet='일반식',actualHelp='도움',status='provided',intake='half') for o in targets]
        body={**query,'entries':entries,'requestId':'batch-good'}
        count=lambda:self.db.execute('SELECT count(*) FROM meal_record').fetchone()[0]
        previous=count()
        self.assertEqual(403,self.http('reader',path,'POST',body)[0])
        for idx,changed in enumerate([{**entries[1],'actualDiet':''},{**entries[1],'planItemId':originals[0]['planItemId']},
                {**entries[1],'occurredAt':'2026-11-15T00:00:00+09:00'},entries[0]]):
            bad={**body,'entries':[entries[0],changed],'requestId':'invalid-'+str(idx)}
            self.assertIn(self.http('meal_staff',path,'POST',bad)[0],(400,409))
            self.assertEqual('error',self.code('meal_staff','meal.recordBatch',**bad)[1]['status'])
            self.assertEqual(previous,count())
        empty={**body,'entries':[]}
        self.assertEqual(400,self.http('meal_staff',path,'POST',empty)[0])
        self.assertEqual(previous,count())
        result=call('meal.recordBatch',**body)
        self.assertEqual((201,result),self.http('meal_staff',path,'POST',body))
        self.assertEqual([o['planItemId'] for o in targets],[r['planItemId'] for r in result['items']])
        self.assertEqual(previous+2,count())
        self.assertEqual(409,self.http('meal_staff',path,'POST',{**body,'entries':entries[:1]})[0])
        self.assertEqual([],next(o['records'] for o in call('meal.batchOptions',**query)['options'] if o['planItemId']==added[0]['planItemId']))
        def html(fields=None):
            data=parse.urlencode(fields,doseq=True).encode() if fields is not None else None
            req=request.Request(self.url+'/pc/2-1-1/batch?'+parse.urlencode(query),data=data,
                headers={'cookie':'session='+self.sessions['meal_staff'],'origin':self.url,'accept':'text/html'})
            return request.urlopen(req).read().decode()
        initial=html()
        self.assertNotIn('checked=""',initial)
        self.assertNotIn('name="actualDiet"',initial)
        keys=[str(o['admissionId'])+':'+str(o['planItemId']) for o in targets]
        form={**query,'requestId':'pc-batch','selected':keys}
        for k in keys:form.update({k+'.time':'13:00',k+'.status':'not_provided',k+'.reason':'보호자 동반 외식'})
        self.assertIn('보호자 동반 외식',html(form))
        self.assertEqual(previous+4,count())
        self.assertIn('보호자 동반 외식',html(form))
        self.assertEqual(previous+4,count())

if __name__=='__main__': unittest.main()
