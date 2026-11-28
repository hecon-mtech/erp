"""Run after npm run build. All staff, sessions and writes use a temporary facility DB."""
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import sqlite3
import subprocess
import tempfile
import time
import unittest
from urllib import error, request

WEB = Path(__file__).resolve().parents[1]


class FacilityServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / 'data').mkdir()
        (root / 'database').symlink_to(WEB / 'database')
        data = root / 'data/facility.sqlite'
        shutil.copy(WEB / 'database/example.sqlite', data)
        cls.db = sqlite3.connect(data, isolation_level=None)
        cls.addClassCleanup(cls.db.close)
        cls.sessions = {}
        for name, roles in [('reader', ['viewer']), ('manager', ['plan_manager']), ('editor', ['plan_editor']), ('meal_staff', ['care_worker']), ('planner2', ['plan_manager']),
                            ('assessor', ['care_worker','assessor','other_job'])]:
            cls.db.execute('INSERT INTO staff VALUES (?,?)', (name, name+'@example.test'))
            cls.db.executemany('INSERT INTO staff_role VALUES (?,?)', [(name,r) for r in roles])
            token = secrets.token_hex(32)
            cls.sessions[name] = token
            cls.db.execute('INSERT INTO session VALUES (?,?,?)', (hashlib.sha256(token.encode()).hexdigest(),name,int(time.time()+600)*1000))
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port = sock.getsockname()[1]
        cls.url = f'http://127.0.0.1:{port}'
        proc = subprocess.Popen(['node', WEB / 'build/index.js'], cwd=root, stdout=subprocess.DEVNULL,
                                env={**os.environ,'HOST':'127.0.0.1','PORT':str(port),'ORIGIN':cls.url})
        def stop():
            proc.terminate()
            proc.wait(timeout=10)
        cls.addClassCleanup(stop)
        for _ in range(100):
            try:
                request.urlopen(cls.url,timeout=1).close()
                break
            except OSError:
                time.sleep(.05)
        else:
            raise RuntimeError('Test facility server failed to start')

    def http(self, actor, path, method='GET', body=None):
        headers = {'accept':'application/json','content-type':'application/json','origin':self.url}
        if actor:
            headers['cookie'] = 'session='+self.sessions[actor]
        req = request.Request(self.url+path, method=method, headers=headers,
                              data=None if body is None else json.dumps(body).encode())
        try:
            response = request.urlopen(req,timeout=10)
        except error.HTTPError as failure:
            response = failure
        with response:
            return response.status, json.load(response)

    def code(self, actor, op, **fields):
        command = json.dumps({'operation':op,'arguments':fields})
        return self.http(actor,'/api/code-mode/execute','POST',{'code':f'return call({command})'})


class FacilityPermissions(FacilityServer):
    def test_accounts_and_revoked_receipt(self):
        path='/api/care-plans/1'
        self.assertEqual(401,self.http(None,path)[0])
        self.assertEqual(401,self.code(None,'plan.get',planVersionId=1)[0])
        self.assertEqual(403,self.http('reader','/api/not-registered')[0])
        self.assertEqual(200,self.http('reader',path)[0])
        self.assertEqual('success',self.code('reader','plan.get',planVersionId=1)[1]['status'])
        draft=self.code('editor','plan.create',admissionId=1,effectiveFrom='2026-12-01',previousVersionId=2,
                        changeReason='검수',assessmentIds=[1],requestId='auth-create')[1]['result']['planVersionId']
        item=dict(serviceCode='lunch',assistanceLevel='부분 도움',frequency='매일',count=1,scheduledTime='12:00',responsibleRole='care_worker')
        self.assertEqual('success',self.code('editor','plan.edit',planVersionId=draft,expectedRevision=1,items=[item],requestId='auth-edit')[1]['status'])
        body=dict(expectedRevision=2,reviewPeriod=True,requestId='auth-confirm')
        url=f'/api/care-plans/{draft}/confirm'
        for actor in ['reader','editor']:
            self.assertEqual(403,self.http(actor,url,'POST',body)[0])
            self.assertEqual(403,self.code(actor,'plan.confirm',planVersionId=draft,**body)[0])
        success=self.http('manager',url,'POST',body)
        self.assertEqual((200,'confirmed'),(success[0],success[1]['status']))
        # Simultaneous web requests must use their own sessions.
        with concurrent.futures.ThreadPoolExecutor() as pool:
            responses=list(pool.map(lambda actor:self.code(actor,'plan.confirm',planVersionId=draft,**body), ['reader','manager']))
        self.assertEqual([403,200],[r[0] for r in responses])
        self.assertEqual(success[1],responses[1][1]['result'])
        self.db.execute("DELETE FROM staff_role WHERE staff_id='manager'")
        self.assertEqual(403,self.http('manager',url,'POST',body)[0])
        self.assertEqual(403,self.code('manager','plan.confirm',planVersionId=draft,**body)[0])
        self.db.execute("DELETE FROM session WHERE staff_sub='manager'")
        self.assertEqual(401,self.http('manager',url,'POST',body)[0])

    def test_item_role_rechecked_on_replay(self):
        self.db.execute("INSERT INTO assessment_template_item VALUES(1000001,'team','협업','검토','text','other_job',0)")
        a=self.code('assessor','assessment.create',admissionId=1,templateVersionId=1000001,assessedOn='2026-11-01',requestId='assess-create')[1]['result']['assessmentId']
        args=dict(assessmentId=a,expectedRevision=1,answers=[{'itemCode':'observation','value':'관찰'}],requestId='assess-answer')
        self.assertEqual('success',self.code('assessor','assessment.answer',**args)[1]['status'])
        self.db.execute("DELETE FROM staff_role WHERE staff_id='assessor' AND role='care_worker'")
        status,denied=self.code('assessor','assessment.answer',**args)
        self.assertEqual((403,'role_required'),(status,denied['error']['code']))
        self.assertEqual(1,self.db.execute('SELECT count(*) FROM assessment_answer WHERE assessment_id=?',(a,)).fetchone()[0])

class MealRecords(FacilityServer):
    def test_meal_record_workflow(self):
        day = '2026-11-14'
        def meals(date=day):
            return self.code('reader','meal.list',admissionId=1,date=date)[1]['result']['meals']
        body=dict(admissionId=1,meal='lunch',occurredAt=day+'T12:20:00+09:00',status='provided',
                  actualDiet='다진식',actualHelp='부분 도움',intake='half',requestId='lunch-1')
        def record(**changes):
            return self.code('meal_staff','meal.record',**(body|changes))[1]

        self.assertEqual([],meals())
        self.assertEqual(403,self.code('reader','meal.record',**body)[0])
        first=record()
        self.assertEqual('success',first['status'])
        self.assertEqual(first,record())
        self.assertEqual('request_conflict',record(intake='none')['error']['code'])
        self.assertEqual(1,len(meals()))
        again=record(requestId='lunch-2',occurredAt=day+'T12:50:00+09:00',intake='none')
        self.assertNotEqual(first['result']['mealId'],again['result']['mealId'])
        self.assertEqual(2,len(meals()))
        missing=dict(body,status='not_provided',requestId='lunch-3')
        for k in ['intake','actualDiet','actualHelp']: del missing[k]
        self.assertEqual(['reason'],self.code('meal_staff','meal.record',**missing)[1]['requiredFields'])
        missed=self.code('meal_staff','meal.record',**missing,reason='시설 외출',
                         )[1]
        self.assertEqual('success',missed['status'])
        self.assertEqual('success',record(requestId='next-day',occurredAt=day+'T15:00:00Z')['status'])
        self.assertEqual(1,len(meals('2026-11-15')))
        # Confirm a successor after recording the meals and check the immutable sources.
        draft=self.code('planner2','plan.create',admissionId=1,effectiveFrom='2026-11-15',previousVersionId=2,
                        changeReason='도움 변경',assessmentIds=[1],requestId='meal-plan')[1]['result']['planVersionId']
        item=dict(serviceCode='meal.lunch',assistanceLevel='전적인 도움',frequency='매일',count=1,
                  scheduledTime='12:00',responsibleRole='care_worker',plannedDiet='죽')
        self.assertEqual('success',self.code('planner2','plan.edit',planVersionId=draft,expectedRevision=1,items=[item],requestId='meal-plan-edit')[1]['status'])
        self.assertEqual('success',self.code('planner2','plan.confirm',planVersionId=draft,expectedRevision=2,reviewPeriod=True,requestId='meal-plan-confirm')[1]['status'])
        rows=meals()
        by_id={r['id']:r for r in rows}
        actual=by_id[first['result']['mealId']]
        self.assertEqual((2,'일반식','다진식','half','meal_staff','meal_staff'),
                         tuple(actual[k] for k in ('planVersionId','plannedDiet','actualDiet','intake','performer','recorder')))
        self.assertEqual('none',by_id[again['result']['mealId']]['intake'])
        absent=by_id[missed['result']['mealId']]
        self.assertEqual(('not_provided',None,None,'시설 외출'),tuple(absent[k] for k in ('status','performer','intake','reason')))
        self.assertEqual(2,meals('2026-11-15')[0]['planVersionId'])
        revised=record(requestId='after-change',occurredAt='2026-11-15T12:20:00+09:00')
        self.assertEqual(draft,revised['result']['planVersionId'])
        self.assertEqual('죽',meals('2026-11-15')[-1]['plannedDiet'])

        groups=[
            dict(residents=[dict(name='예시가람')],dates=dict(mode='recorded'),meals=['lunch']),
            dict(residents=[dict(name='예시나래')],dates=dict(mode='dates',values=[day]),meals=['dinner'])
        ]
        items=self.code('reader','meal.compare',groups=groups+[groups[0]])[1]['result']['items']
        self.assertEqual([(1,day,'lunch'),(1,'2026-11-15','lunch'),(2,day,'dinner')],
                         [(item['residentId'],item['date'],item['meal']) for item in items])
        self.assertEqual(3,len(items[0]['stays'][0]['records']))
        after=items[1]['stays'][0]
        self.assertEqual(['일반식','죽'],[r['plannedDiet'] for r in after['records']])
        self.assertEqual('죽',after['plans'][0]['planned_diet'])
        self.assertEqual([],items[2]['stays'])

    def test_grouped_read_contract(self):
        path='/api/meal-comparison'
        def compare(groups,**options):
            return self.code('reader','meal.compare',groups=groups,**options)[1]
        group=dict(residents=[dict(residentId=1)],dates=dict(mode='range',**{'from':'2026-11-01','to':'2026-11-30'}),meals=['lunch'])
        page=compare([group])
        self.assertEqual('success',page['status'])
        self.assertEqual(25,len(page['result']['items']))
        rest=compare([group],page=page['result']['nextPage'])['result']
        self.assertEqual(['2026-11-%02d'%d for d in range(26,31)],[i['date'] for i in rest['items']])
        self.assertIsNone(rest['nextPage'])
        self.assertEqual(401,self.http(None,path,'POST',dict(groups=[group]))[0])
        self.db.execute("DELETE FROM staff_role WHERE staff_id='editor'")
        self.assertEqual(403,self.http('editor',path,'POST',dict(groups=[group]))[0])
        self.assertEqual(403,self.code('editor','meal.compare',groups=[group])[0])
        legacy=dict(name='예시가람',meal='lunch',date='2026-11-14')
        from urllib.parse import urlencode
        self.assertEqual(self.http('reader',path+'?'+urlencode(legacy))[1],
                         self.code('reader','meal.compare',**legacy)[1]['result'])
        self.db.execute("INSERT INTO resident VALUES(89,'동명예시','1950-01-01'),(90,'동명예시','1951-01-01')")
        other=dict(residents=[dict(name='동명예시')],dates=dict(mode='recorded'),meals=['dinner'])
        ambiguous=compare([group,other])
        self.assertEqual('needs_input',ambiguous['status'])
        self.assertEqual(1,ambiguous['result']['unresolved']['groupIndex'])
        other['residents'][0]['residentId']=90
        resolved=compare([other])['result']['items']
        self.assertEqual([(90,None,[])],[(i['residentId'],i['date'],i['stays']) for i in resolved])
        typo=dict(other,residents=[dict(name='예시다은')])
        proposed=compare([group,typo])
        self.assertEqual('needs_input',proposed['status'])
        choice=proposed['result']['unresolved']
        self.assertEqual(('similar',1,['예시다온']),(choice['kind'],choice['groupIndex'],[p['name'] for p in choice['people']]))
        self.assertEqual([],proposed['result']['items'])
        missing=compare([dict(other,residents=[dict(name='홍길동')])])['result']['unresolved']
        self.assertEqual(('missing',[]),(missing['kind'],missing['people']))
        self.assertEqual('error',compare([dict(group,dates=dict(mode='range',**{'from':'2026-12-01','to':'2026-11-01'}))])['status'])


if __name__=='__main__':
    unittest.main()
