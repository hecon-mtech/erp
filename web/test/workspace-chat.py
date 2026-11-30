"""Chat contract including actual session permissions; the model transport is deterministic."""
import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch
from authorization import FacilityServer,WEB


class WorkspaceChat(FacilityServer):
    @classmethod
    def setUpClass(cls):
        with patch.dict(os.environ,{'NODE_OPTIONS':'--import='+str(WEB/'test/workspace-chat-model.mjs'),'OPENAI_API_KEY':'synthetic-test-key'}):
            super().setUpClass()
        cls.db.execute("DELETE FROM staff_role WHERE staff_id='manager'")
        cls.db.execute("INSERT INTO staff_role VALUES ('manager','pc_operations')")

    def test_legacy_chat_route(self):
        body=dict(history=[dict(role='user',content='메뉴 목록')])
        for path in ['/api/chat','/api/meal-chat']:
            status,reply=self.http('manager',path,'POST',body)
            self.assertEqual((200,'workspace.schema','success'),(status,reply['operation'],reply['status']))

    def test_execute_requires_current_search_hit(self):
        status,reply=self.http('manager','/api/chat','POST',dict(history=[dict(role='user',content='검색 범위 검수')]))
        self.assertEqual(502,status)
        self.assertEqual('model_response',reply['error']['code'])

    def test_chat(self):
        history=[]
        def ask(msg,previous=None):
            history.append(dict(role='user',content=msg))
            _,result=self.http('manager','/api/chat','POST',dict(history=history,continuation=previous))
            history.append(dict(role='assistant',content=result['message']))
            return result
        menus=ask('메뉴 목록')
        self.assertTrue(menus['result']['table']['rows'])
        detail=menus['result']['sections']
        self.assertTrue(any('입력 항목' in section['title'] and section['table']['rows'] for section in detail))
        self.assertNotIn('8-1',[m['code'] for m in menus['result']['data']['menus']])
        no_access=ask('8-1 직원 대장을 만들자')
        self.assertEqual(('error','permission_denied'),(no_access['status'],no_access['error']['code']))
        request=ask('2026-11-14 1층 비상구 점검 등록')
        self.assertEqual('needs_input',request['status'])
        self.assertEqual(['values.status','values.findings'],request['requiredFields'])
        self.assertIn('정상 / 이상 / 재확인 완료',request['message'])
        verified=ask('점검 결과 정상. 비상구 확인.',request['result']['continuation'])
        self.assertEqual(['confirmation'],verified['requiredFields'],verified)
        self.assertNotIn('checkItem',verified['message'])
        self.assertIn('점검 항목 · 비상구',verified['message'])
        self.assertEqual(0,self.db.execute("SELECT count(*) FROM pc_record").fetchone()[0])
        pending=verified['result']['continuation']
        _,saved=self.http('manager','/api/chat','POST',dict(action='confirm',continuation=pending))
        self.assertEqual('success',saved['status'])
        result=ask('방금 업무 다시 조회',saved['result']['continuation'])
        self.assertEqual('success',result['status'],result)
        self.assertIn('점검 내용 · 비상구 확인',str(result['result']['table']))
        self.db.execute("DELETE FROM staff_role WHERE staff_id='manager'")
        self.db.execute("INSERT INTO staff_role VALUES ('manager','pc_operations_viewer')")
        status,_=self.http('manager','/api/chat','POST',dict(action='confirm',continuation=pending))
        self.assertEqual(403,status)
        self.assertEqual(1,self.db.execute("SELECT count(*) FROM pc_record").fetchone()[0])

    def test_required_field_forms_and_temporal_replies(self):
        self.db.executemany("INSERT INTO staff_role VALUES ('editor',?)",[('admissions_clerk',),('pc_family_viewer',)])
        def send(**body):
            return self.http('editor','/api/chat','POST',body)[1]
        def ask(text,previous=None):
            return send(history=[dict(role='user',content=text)],continuation=previous)
        def token(reply): return reply['result']['continuation']
        first=ask('1번 수급자 입소')
        self.assertEqual('datetime',first['result']['fields'][0]['type'])
        partial=ask('2026년 11월 25일',token(first))
        self.assertEqual('2026-11-25',partial['result']['fields'][0]['initial'])
        self.assertNotIn('confirmation',partial['requiredFields'])
        clock=ask('오후 3시',token(partial))
        self.assertIn('2026-11-25T15:00:00+09:00',clock['message'])
        self.assertEqual('confirm',clock['result']['form'])
        spoof=send(action='fields',fields=dict(admittedAt='2026-11-25T15:00:00+09:00',residentId='7'),continuation=token(first))
        self.assertEqual('error',spoof['status'])
        review=send(action='fields',fields=dict(admittedAt='2026-11-25T15:00:00+09:00'),continuation=token(first))
        self.assertEqual(clock['message'],review['message'])
        dash=ask('수급자 전체 현황')
        self.assertEqual('기준일',dash['result']['fields'][0]['label'])
        current=ask('지금',token(dash))
        self.assertEqual('success',current['status'],current)
        selected=send(action='fields',fields=dict(date='2026-11-25'),continuation=token(dash))
        self.assertEqual('success',selected['status'],selected)
        counts=selected['result']['data']['counts']
        self.assertIn(f"재원 수급자는 {counts['residents']}명",selected['message'])
        self.assertIn(f"시설 안에는 {counts['residents']-counts['away']}명",selected['message'])
        self.assertIn('2026-11-25',selected['message'])
        self.assertEqual('면회',selected['result']['table']['rows'][-1][0])
        raw=selected['result']['data']
        for section,key in zip(selected['result']['sections'],('stays','schedule','visits'),strict=True):
            self.assertEqual(len(raw[key]),len(section['table']['rows']))
            for row,person in zip(section['table']['rows'],raw[key],strict=True):
                self.assertIn(person['name'],row)
        self.assertIn('외출·외박 중',selected['result']['sections'][0]['table']['columns'])

    def test_pending_admission_survives_dashboard_then_appears_after_confirmation(self):
        actor='meal_staff'
        self.db.executemany("INSERT INTO staff_role VALUES (?,?)",[(actor,'admissions_clerk'),(actor,'pc_family_viewer')])
        person=self.http(actor,'/api/residents','POST',dict(name='입소검수',birthDate='1940-01-01',requestId='pending-person'))[1]['residentId']
        def chat(**body):
            status,result=self.http(actor,'/api/chat','POST',body)
            self.assertEqual(200,status,result)
            return result
        def ask(text,token=None):
            return chat(history=[dict(role='user',content=text)],continuation=token)
        def dashboard(token=None):
            prompt=ask('수급자 전체 현황',token)
            return chat(action='fields',fields={'date':'2026-11-28'},continuation=prompt['result']['continuation'])['result']['data']
        first=ask(str(person)+'번 수급자 입소')
        pending=chat(action='fields',fields={'admittedAt':'2026-11-28T00:00:00+09:00'},continuation=first['result']['continuation'])
        self.assertIn('저장 대기',pending['message'])
        token=pending['result']['continuation']
        before=dashboard(token)
        self.assertFalse(any(row['residentId']==person for row in before['stays']))
        saved=chat(action='confirm',continuation=token)
        self.assertIn('입소를 저장했습니다',saved['message'])
        after=dashboard()
        self.assertEqual(before['counts']['residents']+1,after['counts']['residents'])
        self.assertEqual(before['counts']['admissions']+1,after['counts']['admissions'])
        self.assertTrue(any(row['residentId']==person and row['kind']=='재원' for row in after['stays']))

    def test_room_assignment_keeps_named_subject(self):
        actor='reader'
        self.db.execute("INSERT INTO staff_role VALUES (?, 'admissions_clerk')",(actor,))
        def turn(message,continuation=None):
            status,result=self.http(actor,'/api/chat','POST',dict(history=[dict(role='user',content=message)],continuation=continuation))
            self.assertEqual(status,200,result)
            return result
        room=turn('예시가람 병실 배정하자')
        self.assertEqual(['roomName'],room['requiredFields'])
        clock=turn('204호',room['result']['continuation'])
        self.assertEqual(['effectiveAt'],clock['requiredFields'])
        review=turn('지금',clock['result']['continuation'])
        self.assertEqual(['confirmation'],review['requiredFields'])
        self.assertIn('예시가람 어르신 · 204호',review['message'])
        status,saved=self.http(actor,'/api/chat','POST',dict(action='confirm',continuation=review['result']['continuation']))
        self.assertEqual((200,'success'),(status,saved['status']),saved)
        self.assertEqual(('204호',),self.db.execute('SELECT room_name FROM room_assignment WHERE admission_id=1 ORDER BY effective_at DESC LIMIT 1').fetchone())

    def test_shared_subject_condition_and_partial_inputs(self):
        actor='assessor'
        def send(msg,previous=None):
            status,result=self.http(actor,'/api/chat','POST',dict(history=[dict(role='user',content=msg)],continuation=previous))
            self.assertEqual(200,status,result)
            return result
        meal=send('예시가람 식사 기록 조회')
        self.assertEqual(['date'],meal['requiredFields'])
        result=send('2026년 11월 14일',meal['result']['continuation'])
        self.assertEqual(('meal.list','success'),(result['operation'],result['status']))
        plan=send('그분 같은 날 유효 계획',result['result']['continuation'])
        self.assertEqual(('plan.effective','success'),(plan['operation'],plan['status']))
        expected=self.code(actor,'plan.effective',admissionId=1,date='2026-11-14')[1]['result']
        self.assertEqual(expected,plan['result']['data'])
        note=send('예시가람 보호자 상담 기록')
        self.assertEqual(['occurredAt'],note['requiredFields'])
        review=send('지금',note['result']['continuation'])
        self.assertEqual(['confirmation'],review['requiredFields'])
        self.assertIn('생활 안내',review['message'])
        status,saved=self.http(actor,'/api/chat','POST',dict(action='confirm',continuation=review['result']['continuation']))
        self.assertEqual((200,'success'),(status,saved['status']),saved)
        self.assertEqual((1,'생활 안내'),self.db.execute('SELECT resident_id,summary FROM consultation ORDER BY id DESC LIMIT 1').fetchone())
        self.db.execute("INSERT INTO resident(name,birth_date) VALUES ('예시가람','1959-01-02')")
        try:
            ambiguous=send('예시가람 식사 기록 조회')
            self.assertEqual(['residentId'],ambiguous['requiredFields'])
            selected=send('1',ambiguous['result']['continuation'])
            self.assertEqual(['date'],selected['requiredFields'])
        finally:
            self.db.execute("DELETE FROM resident WHERE name='예시가람' AND birth_date='1959-01-02'")

    def test_ambiguous_purpose_streams_a_question_before_execution(self):
        from urllib import request
        headers={'accept':'application/x-ndjson','content-type':'application/json','origin':self.url,
                 'cookie':'session='+self.sessions['manager']}
        body={'history':[{'role':'user','content':'예시가람의 11월 14일 점심은?'}]}
        req=request.Request(self.url+'/api/chat',headers=headers,data=json.dumps(body).encode())
        with request.urlopen(req,timeout=10) as res:
            frames=[json.loads(line) for line in res]
        self.assertEqual('status',frames[0]['kind'])
        end=frames[-1]
        self.assertEqual(('result','ask_staff','needs_input',None),
                         (end['kind'],end['tools'],end['reply']['status'],end['reply']['operation']))
        self.assertEqual(['operation'],end['reply']['requiredFields'])
        deltas=[f['text'] for f in frames if f['kind']=='delta']
        self.assertGreater(len(deltas),1)
        self.assertEqual(end['reply']['message'],''.join(deltas))

    def test_meal_end_without_start(self):
        def ask(text,token=None):
            status,r=self.http('reader','/api/chat','POST',dict(history=[dict(role='user',content=text)],continuation=token))
            self.assertEqual(200,status,r)
            return r
        draft=ask('예시가람 어르신 점심은 드셨나요?')
        self.assertEqual('mealDates',draft['result']['form'])
        for reply in ['여태까지','2026-11-14까지']:
            result=ask(reply,draft['result']['continuation'])
            self.assertEqual(('meal.compare','success'),(result['operation'],result['status']))
            self.assertTrue(all(item['name']=='예시가람' and item['meal']=='lunch' for item in result['result']['items']))

if __name__=='__main__':
    unittest.main()
