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

    def test_chat(self):
        history=[]
        def ask(msg,previous=None):
            history.append(dict(role='user',content=msg))
            _,result=self.http('manager','/api/meal-chat','POST',dict(history=history,continuation=previous))
            history.append(dict(role='assistant',content=result['message']))
            return result
        menus=ask('메뉴 목록')
        self.assertTrue(menus['result']['table']['rows'])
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
        _,saved=self.http('manager','/api/meal-chat','POST',dict(action='confirm',continuation=pending))
        self.assertEqual('success',saved['status'])
        result=ask('방금 업무 다시 조회',saved['result']['continuation'])
        self.assertEqual('success',result['status'],result)
        self.assertIn('점검 내용 · 비상구 확인',str(result['result']['table']))
        self.db.execute("DELETE FROM staff_role WHERE staff_id='manager'")
        self.db.execute("INSERT INTO staff_role VALUES ('manager','pc_operations_viewer')")
        status,_=self.http('manager','/api/meal-chat','POST',dict(action='confirm',continuation=pending))
        self.assertEqual(403,status)
        self.assertEqual(1,self.db.execute("SELECT count(*) FROM pc_record").fetchone()[0])

    def test_required_field_forms_and_temporal_replies(self):
        self.db.executemany("INSERT INTO staff_role VALUES ('editor',?)",[('admissions_clerk',),('pc_family_viewer',)])
        def send(**body):
            return self.http('editor','/api/meal-chat','POST',body)[1]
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

if __name__=='__main__':
    unittest.main()
