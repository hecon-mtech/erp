"""Verify PC workflows against real Code Mode dispatch, API reads and an isolated facility."""
import re
import unittest
from urllib import parse,request

from authorization import FacilityServer


class OperationsFlows(FacilityServer):
    def setUp(self):
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','pc_demo')")
        self.count=0

    def write(self,menu,values,subject=None,date='2026-11-14',ok=True):
        self.count+=1
        fields=dict(date=date,menu=menu,values=values,requestId=f'{self.id()}-{self.count}')
        if subject is not None: fields['subjectId']=str(subject)
        _,result=self.code('manager','workspace.record',**fields)
        self.assertEqual('success' if ok else 'error',result['status'],result)
        return result.get('result') or {}

    def records(self,menu,date='2026-11-14'):
        status,result=self.http('manager','/api/pc-workspaces/'+menu+'/records?from='+date+'&to='+date)
        self.assertEqual(200,status,result)
        return result['rows']

    def test_rehab_schedule_and_provider(self):
        date='2026-11-12'
        plan=dict(therapy='통합검수',startTime='09:00',endTime='09:30',therapist='reader',site='재활실',status='예정')
        schedule=self.write('4-2',plan,1,date)['id']
        self.write('4-2',plan,1,date,ok=False)
        actual=dict(therapy=plan['therapy'],startTime='09:00',endTime='09:25',therapist='reader',
                    status='실시',observations='실시 확인',scheduleId=schedule)
        self.write('4-1',actual,2,date,ok=False)
        record=self.write('4-1',actual,1,date)['id']
        self.write('4-2',{**plan,'status':'취소','scheduleId':schedule,'reason':'취소 요청'},1,date,ok=False)
        self.assertIn(record,[r['id'] for r in self.records('4-3',date)])
        employee=next(r for r in self.records('8-12',date) if r['id']==record)
        self.assertEqual('reader',employee['subjectId'])
        self.assertNotIn('observations',employee['values'])

    def test_cancellation_and_negative_attendance(self):
        date='2026-11-13'
        plan=dict(program='독서 활동',startTime='13:30',endTime='14:00',facilitator='reader',site='생활실',status='예정')
        schedule=self.write('5-2',plan,1,date)['id']
        cancel={**plan,'status':'취소','scheduleId':schedule,'reason':'일정 변경'}
        self.write('5-2',cancel,1,date)
        self.write('5-2',cancel,1,date,ok=False)
        self.assertEqual([(schedule,'취소')],[(r['id'],r['values']['status']) for r in self.records('5-10',date)])
        row=self.write('5-1',dict(program='독서 활동',startTime='13:30',endTime='14:00',facilitator='reader',
                                  attendance='불참',response='본인 사정'),1,date)
        self.assertNotIn(row['id'],[r['id'] for r in self.records('5-7',date)])
        self.assertIn(row['id'],[r['id'] for r in self.records('5-8',date)])
        printed=request.urlopen(request.Request(self.url+'/pc/5-8?date='+date,headers={
            'cookie':'session='+self.sessions['manager'],'accept':'text/html'})).read().decode()
        printed=re.sub(r'<!--.*?-->','',printed,flags=re.S)
        self.assertRegex(printed,r'<button[^>]*>\s*출력\s*</button>')
        self.assertIn('본인 사정',printed)
        self.assertIn('5-1 · '+str(row['id']),printed)
        self.assertIn('manager</td>',printed)

    def test_case_follow_up(self):
        date='2026-11-14'
        base=dict(caseKey='검수 사례',evidence='기록 4번',summary='관찰 기록 검토')
        def advance(stage,**extra):
            return self.write('8-5',{**base,'stage':stage,**extra},1,date)
        advance('선정')
        advance('회의',participants='간호·요양 팀 의견',action='활동 계획 변경',owner='담당 직원')
        advance('조치 반영',actionKey='A',action='산책 변경',source='제공 기록 12',owner='담당 직원')
        self.write('8-5',{**base,'stage':'종결'},1,date,ok=False)
        self.write('8-5',{**base,'stage':'후속 평가','actionKey':'B','reviewDate':date},1,date,ok=False)
        advance('후속 평가',actionKey='A',reviewDate=date)
        advance('종결')
        self.assertEqual('종결',self.records('8-5')[-1]['values']['stage'])

    def test_annual_checks_and_weekly_menu(self):
        headers={'cookie':'session='+self.sessions['manager'],'accept':'text/html','origin':self.url}
        def html(path,data=None):
            return request.urlopen(request.Request(self.url+path,headers=headers,data=parse.urlencode(data).encode() if data else None)).read().decode()
        def listed(menu,begin,end,subject=None):
            fields={'from':begin,'to':end}
            if subject:fields['subjectId']=subject
            api=self.http('manager','/api/pc-workspaces/'+menu+'/records?'+parse.urlencode(fields))[1]
            chat=self.code('manager','workspace.list',menu=menu,**fields)[1]
            self.assertEqual(api,chat['result'])
            return api

        for code,subject,values,category in [
            ('1-7','1',dict(kind='건강검진',status='완료',finding='연간 확인'),'인권 확인'),
            ('8-9','reader',dict(category='건강검진',status='완료',organization='검수 기관'),'근골격계 확인')]:
            source=self.write(code,values,subject,'2026-03-12')['id']
            report=listed(code,'2026-01-01','2026-12-31',subject)
            recorded=next(r for r in report['coverage'] if r['category']=='건강검진')
            self.assertEqual((source,'manager','완료'),(recorded['recordId'],recorded['recorder'],recorded['status']))
            self.assertTrue(any(r['category']==category and r['status']=='미작성' and r['recordId'] is None for r in report['coverage']))
            self.assertTrue(all(r['status']=='미작성' for r in listed(code,'2026-04-01','2026-04-30',subject)['coverage']))
            page=html('/pc/'+code+'?date=2026-11-14')
            self.assertIn('2026-01-01',page);self.assertIn('2026-12-31',page)

        form=dict(date='2026-03-15',subjectId='1',requestId='keep-annual-range')
        form.update({'field.kind':'인권 확인','field.status':'완료','field.finding':'상반기 확인',
                     'filter.from':'2026-03-01','filter.to':'2026-03-31'})
        period=html('/pc/1-7?/record',form)
        self.assertIn('상반기 확인',period)
        self.assertRegex(period,r'<input(?=[^>]*name="from")(?=[^>]*value="2026-03-01")[^>]*>')
        self.assertRegex(period,r'<input(?=[^>]*name="to")(?=[^>]*value="2026-03-31")[^>]*>')

        self.write('6-1',dict(meal='점심',menu='검수 식단',diet='일반식'),None,'2026-11-09')
        weekly=html('/pc/6-1?date=2026-11-14')
        self.assertIn('2026-11-09',weekly);self.assertIn('2026-11-15',weekly);self.assertIn('검수 식단',weekly)
        event=self.write('8-3',dict(activity='연간 기간 검수',until='2026-01-02',category='교육',site='교육실'),'reader','2025-12-31')
        self.assertIn(event['id'],[r['id'] for r in listed('8-3','2026-01-01','2026-12-31')['rows']])
        self.assertIn('연간 기간 검수',html('/pc/8-3?date=2026-06-01'))

    def test_operations_log_revision(self):
        date='2026-11-10'
        base=dict(unit='기관',summary='일지 검수')
        def entry(status,**extra):
            return self.write('6-4',{**base,'status':status,**extra},None,date)['id']
        first=entry('초안')
        self.write('6-4',{**base,'status':'초안'},None,date,ok=False)
        review=entry('검토 대기',previousId=first)
        self.write('6-2',dict(site='거실',checkItem='비상구',status='정상',findings='확인'),None,date)
        self.write('6-4',{**base,'status':'확정','previousId':review},None,date,ok=False)
        revision=entry('보완 필요',previousId=review,reason='점검 변경')
        review=entry('검토 대기',previousId=revision)
        final=entry('확정',previousId=review)
        self.write('6-2',dict(site='주방',checkItem='보관 상태',status='정상',findings='확인'),None,date)
        row=next(r for r in self.records('6-4',date) if r['id']==final)
        self.assertEqual(('재검토 필요',5),(row['values']['reviewState'],row['values']['revision']))
        self.assertIn('점검 원기록 1건',row['values']['dailySummary'])
        page=request.urlopen(request.Request(self.url+'/pc/6-4?date='+date,headers={
          'cookie':'session='+self.sessions['manager'],'accept':'text/html'})).read().decode()
        self.assertIn('시설 운영일지 달력',page)
        self.assertIn('재검토 필요',page)


if __name__=='__main__':
    unittest.main()
