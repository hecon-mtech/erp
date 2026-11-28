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

if __name__=='__main__':
    unittest.main()
