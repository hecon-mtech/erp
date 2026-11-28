"""Optional live model exercise using only a disposable synthetic facility and test prompts."""
import json
import os
import unittest
from urllib import request,error
from authorization import FacilityServer


@unittest.skipUnless(os.environ.get('MTECH_TEST_LIVE_CHAT')=='1','live model opt-in required')
class LiveChat(FacilityServer):
    def turn(self,data,actor='manager'):
        req=request.Request(self.url+'/api/meal-chat',data=json.dumps(data).encode(),method='POST',headers={
            'cookie':'session='+self.sessions[actor],'content-type':'application/json','origin':self.url})
        try:
            with request.urlopen(req,timeout=100) as response:return json.load(response)
        except error.HTTPError as exc:
            self.fail(json.load(exc))

    def test_inspection_follow_up(self):
        self.db.execute("INSERT INTO staff_role VALUES ('manager','pc_operations')")
        self.db.execute("DELETE FROM staff_role WHERE staff_id='manager' AND role='plan_manager'")
        history=[]
        def ask(message,continuation=None):
            history.append(dict(role='user',content=message))
            reply=self.turn(dict(history=history,continuation=continuation))
            print('LIVE',reply['operation'],reply['status'],reply['requiredFields'],flush=True)
            history.append(dict(role='assistant',content=reply['message']))
            return reply

        first=ask('2026-11-14 주방의 매일 점검 기록 작성해줘. 점검 항목은 냉장고 온도야.')
        self.assertEqual('workspace.record',first['operation'],first)
        self.assertIn('values.status',first['requiredFields'],first)
        self.assertIn('정상',first['message'])
        self.assertNotIn('values.site',first['requiredFields'])
        review=ask('점검 결과는 정상이고 점검 내용은 온도 4도 확인이야.',first['result']['continuation'])
        self.assertEqual(['confirmation'],review['requiredFields'],review)
        self.assertIn('냉장고 온도',review['message'])
        self.assertEqual(0,self.db.execute("SELECT count(*) FROM pc_record WHERE menu_code='6-2'").fetchone()[0])
        final=self.turn(dict(action='confirm',continuation=review['result']['continuation']))
        self.assertEqual(('workspace.record','success'),(final['operation'],final['status']))
        result=ask('방금 저장한 날짜의 같은 메뉴 기록을 조회해줘.',final['result']['continuation'])
        self.assertEqual(('workspace.list','success'),(result['operation'],result['status']),result)
        self.assertIn('냉장고 온도',str(result['result']['table']))
        self.assertNotIn('급여',str(result['result']['table']))


if __name__=='__main__':
    unittest.main()
