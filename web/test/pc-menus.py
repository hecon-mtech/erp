"""Verify authenticated PC pages and the round trip through native HTML form actions."""
from urllib import parse, request
import json
import re
import unittest

from authorization import FacilityServer, WEB


class PcMenus(FacilityServer):
    def page(self, path, actor='meal_staff', form=None):
        body = parse.urlencode(form).encode() if form else None
        headers = {'cookie': 'session='+self.sessions[actor], 'origin': self.url, 'accept':'text/html'}
        return request.urlopen(request.Request(self.url+path, data=body, headers=headers)).read().decode()

    def test_inputs(self):
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('meal_staff','admissions_clerk')")
        def submit(menu, query, fields):
            page = self.page('/pc/'+menu+query)
            fields['requestId'] = re.search(r'name="requestId" value="([^"]+)"',page)[1]
            return self.page('/pc/'+menu+'?/save',form=fields)

        registered = submit('1-1','',dict(name='상담검수',birthDate='1944-01-02'))
        self.assertIn('1944-01-02',registered)
        resident = self.db.execute("SELECT id FROM resident WHERE name='상담검수'").fetchone()[0]
        consult = submit('1-4','?date=2026-11-14',dict(residentId=resident,participant='guardian',
            time='2026-11-14T11:00',summary='보호자와 일정 논의',followUp='차주 확인'))
        self.assertIn('보호자와 일정 논의',consult)
        self.assertEqual(('차주 확인','meal_staff'),self.db.execute(
            'SELECT follow_up,recorder FROM consultation WHERE resident_id=?',(resident,)).fetchone())

        query = '?'+parse.urlencode(dict(date='2026-11-14',meal='lunch',name='예시가람'))
        page = self.page('/pc/2-1-1'+query)
        plan = re.search(r'<option value="(1:\d+)"',page)[1]
        meal = submit('2-1-1',query,dict(plan=plan,name='예시가람',date='2026-11-14',time='12:25',
            meal='lunch',status='provided',actualDiet='검수식',actualHelp='부분 도움',intake='half'))
        self.assertIn('검수식',meal)
        status, result = self.http('reader','/api/admissions/1/meals?date=2026-11-14')
        self.assertEqual(200,status)
        self.assertTrue(any(r['actualDiet']=='검수식' and r['intake']=='half' for r in result['meals']))

    def test_consultation_http(self):
        path='/api/consultations'
        body=dict(requestId='consult-http',residentId=1,occurredAt='2026-11-14T10:00:00+09:00',
                  participant='resident',summary='산책 일정 상담')
        self.assertEqual(403,self.http('reader',path,'POST',body)[0])
        first=self.http('assessor',path,'POST',body)
        self.assertEqual(201,first[0])
        self.assertEqual(first,self.http('assessor',path,'POST',body))
        self.assertEqual(409,self.http('assessor',path,'POST',{**body,'summary':'다른 내용'})[0])
        self.assertEqual(400,self.http('assessor',path,'POST',{**body,'requestId':'invalid','participant':'other'})[0])
        self.assertEqual(404,self.http('assessor',path,'POST',{**body,'requestId':'missing','residentId':99999})[0])
        status, data=self.http('assessor',path+'?date=2026-11-14')
        self.assertEqual(200,status)
        self.assertIn(first[1]['consultationId'],[r['id'] for r in data['rows']])

    def test_census_matches_source(self):
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('meal_staff','admissions_clerk')")
        resident=self.code('meal_staff','register',name='현원검수',birthDate='1940-01-02',requestId='census-register')[1]['result']['residentId']
        stay=self.code('meal_staff','admit',residentId=resident,admittedAt='2026-11-10T09:00:00+09:00',requestId='census-admit')[1]['result']['admissionId']
        self.code('meal_staff','discharge',admissionId=stay,dischargedAt='2026-11-12T09:00:00+09:00',requestId='census-discharge')
        for day, label in [('2026-11-09','미입소'),('2026-11-10','입소'),('2026-11-12','퇴소')]:
            html=self.page('/pc/1-8?'+parse.urlencode(dict(name='현원검수',date=day)))
            rows=re.findall(r'<tr[^>]*>(.*?)</tr>',html.split('</table>')[0],re.S)
            self.assertIn([label,'1'],[[re.sub(r'<[^>]+>','',cell).strip() for cell in re.findall(r'<td[^>]*>(.*?)</td>',r,re.S)] for r in rows])
            at=day+'T23:59:59+09:00'
            api=self.http('reader','/api/residents?'+parse.urlencode(dict(at=at)))[1]
            self.assertEqual(api,self.code('reader','residents.list',at=at)[1]['result'])

    def test_pc(self):
        catalog = json.loads((WEB/'src/lib/pc/menu.json').read_text())
        items = [m for section in catalog for m in section['menus']]
        self.assertEqual(112, len({m['code'] for m in items}))
        roster = self.page('/pc')
        for item in items:
            self.assertIn(item['title'],roster)
        for code in ['1-1','1-2','1-3','1-8','1-9','1-10','3-4']:
            html = self.page('/pc/'+code+'?date=2026-11-14')
            self.assertIn('<table ',html)
        meal = self.page('/pc/2-1-1?'+parse.urlencode(dict(name='예시가람',meal='lunch',date='2026-11-14')))
        self.assertIn('일반식',meal)
        page = self.page('/pc/1-5?date=2026-11-14')
        token = re.search(r'name="requestId" value="(depart-[^"]+)"',page)[1]
        page = self.page('/pc/1-5?/outing',form=dict(action='depart',target='1',kind='overnight',
                         time='2026-11-14T18:00',requestId=token))
        self.assertIn('복귀 전',page)
        outing_id = self.db.execute('SELECT id FROM outing WHERE admission_id=1').fetchone()[0]
        token = re.search(r'name="requestId" value="(return-[^"]+)"',page)[1]
        self.page('/pc/1-5?/outing',form=dict(action='return',target=outing_id,time='2026-11-15T08:00',requestId=token))
        self.assertIn('외박',self.page('/pc/1-9?date=2026-11-15'))
        self.assertIsNotNone(self.db.execute('SELECT returned_at FROM outing WHERE id=?',(outing_id,)).fetchone()[0])


if __name__ == '__main__':
    unittest.main()
