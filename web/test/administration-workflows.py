"""Real HTTP and Code Mode tests for ledger reconciliation and facility visits."""
import concurrent.futures
from itertools import count
from urllib.parse import urlencode
import unittest
from authorization import FacilityServer

DATE = '2026-11-14'

class AdministrationWorkflows(FacilityServer):
    def setUp(self):
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','pc_demo')")
        self.sequence = count()

    def record(self, code, values, subject='1', date=DATE, ok=True, mode=False):
        args = dict(date=date,values=values,requestId=self.id()+str(next(self.sequence)))
        if subject is not None:
            args['subjectId']=subject
        if mode:
            status, data = self.code('manager','workspace.record',menu=code,**args)
            if ok:
                self.assertEqual((200,'success'),(status,data['status']),data)
                return data['result']['id']
            self.assertEqual('error',data['status'],data)
        else:
            status,data=self.http('manager',f'/api/pc-workspaces/{code}/records','POST',args)
            if ok:
                self.assertEqual(201,status,data)
                return data['id']
            self.assertEqual(400,status,data)

    def test_ledger(self):
        invoice={'state':'초안','from':DATE,'until':DATE,'careCharge':900,'extraCharge':100,'basis':'검수 계약서'}
        draft=self.record('7-1',invoice)
        confirmed=self.record('7-1',{**invoice,'state':'확정','draftId':draft},mode=True)
        self.record('7-1',{**invoice,'state':'확정','draftId':draft},ok=False)
        self.record('7-1',{**invoice,'state':'확정','draftId':draft},subject='2',ok=False)
        cash=self.record('7-2',dict(kind='입금',amount=1100,evidence='deposit-cc'))
        allocation=dict(kind='수납 대사',sourceId=cash,invoiceId=confirmed,amount=1000,evidence='allocation-cc')
        receipt=self.record('7-2',allocation,mode=True)
        self.record('7-2',{**allocation,'amount':1,'evidence':'second-allocation'},ok=False)
        refund=dict(kind='환불',sourceId=receipt,invoiceId=confirmed,amount=100,evidence='refund-cc')
        refund_id=self.record('7-2',refund)
        self.record('7-2',{**refund,'amount':901,'evidence':'second-refund'},ok=False)
        self.record('7-2-1',dict(receiptId=receipt,eligible=901,basis='확인'),ok=False)
        self.record('7-2-1',dict(receiptId=receipt,eligible=900,basis='확인'),mode=True)
        self.record('7-3',dict(invoiceId=confirmed,action='연락',nextReview=DATE),mode=True)
        for menu,expected in [('7-6',[confirmed]),('7-7',[cash]),('7-8',[receipt]),('7-9',[receipt,refund_id])]:
            response=self.code('manager','workspace.list',menu=menu,**{'from':DATE,'to':DATE})
            self.assertEqual(expected,[r['id'] for r in response[1]['result']['rows']])
        status,annual=self.http('manager','/api/pc-workspaces/9-6/records?from=2026-01-01&to=2026-12-31')
        self.assertEqual(200,status)
        self.assertEqual(1000,annual['rows'][0]['values']['총액 (원)'])

    def test_tariff_snapshot(self):
        first=dict(item='시설 급여 검수',category='급여',unit='일',amount=10000,basis='검수 단가',**{'from':'2026-11-01','until':'2026-11-14'})
        self.record('9-3',first,subject=None)
        self.record('9-3',{**first,'from':'2026-11-12','until':'2026-11-13'},subject=None,ok=False)
        second={**first,'from':'2026-11-15','until':'2026-12-31','amount':12000}
        self.record('9-3',second,subject=None)
        values=dict(mode='등록 수가 기간별 적용',item=first['item'],percent=20,extraCharge=100,basis='검수 정책',
                    **{'from':'2026-11-14','until':'2026-11-15'})
        self.record('7-10',values,mode=True)
        report=self.code('manager','workspace.list',menu='7-10',**{'from':DATE,'to':DATE})[1]['result']
        saved=report['rows'][0]['values']
        self.assertEqual((22000,4500,2),(saved['기간별 수가 합계 (원)'],saved['예상 부담금 (원·반올림 전)'],saved['재원 기간과 겹친 일수']))
        self.assertIn('12000원',saved['적용 수가 원기록'])
        change=dict(item=first['item'],category='급여',unit='일',before=10000,after=12000,effective='2026-11-15',
                    reason='요금 변경',stage='안내문 작성',evidence='안내문 2호')
        notice=self.record('10-2-1',change)
        self.record('10-2-1',{**change,'stage':'전달 확인','noticeId':notice,'after':15000},ok=False)
        self.record('10-2-1',{**change,'stage':'전달 확인','noticeId':notice,'evidence':'서면 교부'})
        report=self.code('manager','workspace.list',menu='10-9',**{'from':DATE,'to':DATE})[1]['result']
        self.assertEqual(['전달 확인'],[r['values']['stage'] for r in report['rows']])

    def test_plans_are_distinct_from_actual(self):
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','admissions_clerk')")
        date='2099-01-05'
        url='/api/facility-dashboard?date='+date
        before=self.http('manager',url)[1]
        fields=dict(residentId=1,scheduledOn=date,kind='discharge',action='create',requestId='schedule-test')
        status,saved=self.http('manager','/api/admission-schedule','POST',fields)
        self.assertEqual(201,status,saved)
        self.assertEqual(saved,self.code('manager','admission.schedule',**fields)[1]['result'])
        self.assertEqual(409,self.http('manager','/api/admission-schedule','POST',{**fields,'requestId':'other-key'})[0])
        after=self.http('manager',url)[1]
        self.assertEqual(1,after['counts']['plannedDischarges'])
        self.assertEqual(before['stays'],after['stays'])
        cancelled={**fields,'action':'cancel','scheduleId':saved['scheduleId'],'requestId':'cancel-schedule','reason':'일정 철회'}
        self.assertEqual('success',self.code('manager','admission.schedule',**cancelled)[1]['status'])
        self.assertEqual(before,self.http('manager',url)[1])

    def test_visits(self):
        for key,value in [('면회 회차 예약 정원','1'),('면회 회차 인원 정원','3')]:
            self.record('9-1-1',dict(key=key,value=value,basis='예약 정책'),subject=None)
        initial=dict(status='승인 대기',slot='14:00',place='면회실',visitors=3,eventTime='09:00')
        ids=[self.record('10-7',initial) for _ in range(2)]
        def approve(booking_id):
            fields={**initial,'bookingId':booking_id,'status':'예약 확정','eventTime':'10:00'}
            return self.http('manager','/api/pc-workspaces/10-7/records','POST',dict(date=DATE,subjectId='1',values=fields,requestId=f'approve-{booking_id}'))[0]
        with concurrent.futures.ThreadPoolExecutor() as executor:
            statuses=list(executor.map(approve,ids))
        self.assertEqual([201,400],sorted(statuses))
        first=ids[statuses.index(201)]
        other=ids[statuses.index(400)]
        self.record('10-7',{**initial,'bookingId':other,'status':'취소','eventTime':'10:05'})
        moved={**initial,'bookingId':first,'place':'면회실 B','slot':'14:05','status':'시간 변경','eventTime':'10:30','note':'가족 요청'}
        self.record('10-7',moved,mode=True)
        modified = self.code('manager','workspace.list',menu='10-7',**{'from':DATE,'to':DATE})[1]['result']['rows']
        found=next(row for row in modified if row['id']==first)
        self.assertEqual(('14:05','예약 확정'),(found['values']['slot'],found['values']['status']))
        self.assertIn('시간 변경',found['values']['예약 이력'])
        initial={**initial,'place':'면회실 B','slot':'14:05'}
        self.record('10-7',{**initial,'bookingId':first,'status':'방문 중','eventTime':'14:05'},mode=True)
        self.record('10-7',{**initial,'bookingId':first,'status':'방문 완료','eventTime':'14:00'},ok=False)
        self.record('10-7',{**initial,'bookingId':first,'status':'방문 완료','eventTime':'15:00'})
        for time,count,visiting in [('09:45',0,0),('14:15',3,3),('15:15',3,0)]:
            args={'date':DATE,'at':DATE+'T'+time+':00+09:00'}
            status,result=self.http('manager','/api/facility-dashboard?'+urlencode(args))
            self.assertEqual(200,status,result)
            self.assertEqual((count,visiting),(result['counts']['visitors'],result['counts']['visitingNow']))
            self.assertEqual(result,self.code('manager','facility.dashboard',**args)[1]['result'])
            self.assertEqual(1 if count else 0,result['counts']['visits'])
            self.assertEqual(result['counts']['residents'],len({s['residentId'] for s in result['stays'] if s['kind']=='재원'}))
        self.assertEqual(403,self.http('reader','/api/facility-dashboard?date='+DATE)[0])

if __name__=='__main__':
    unittest.main()
