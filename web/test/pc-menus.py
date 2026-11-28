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
