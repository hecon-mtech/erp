"""Publish/retract a facility profile; check scan authorizations and subscription periods."""
from urllib import request,error
import uuid
import unittest
from authorization import FacilityServer

class FacilityLinksPatrol(FacilityServer):
    def setUp(self):
        self.date=self.db.execute("SELECT date('now','+9 hours')").fetchone()[0]
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','pc_family')")
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('manager','pc_facility')")
        self.db.execute("INSERT OR IGNORE INTO staff_role VALUES ('reader','pc_family')")

    def body(self,values,date=None):
        return dict(date=date or self.date,values=values,requestId=str(uuid.uuid4()))

    def save(self,menu,data,actor='manager',status=201):
        path='/api/pc-workspaces/'+menu+'/records'
        result=self.http(actor,path,'POST',data)
        self.assertEqual(status,result[0],result)
        if status==201:
            reply=self.code(actor,'workspace.record',menu=menu,**data)
            self.assertEqual('success',reply[1]['status'],reply)
            self.assertEqual(result[1],reply[1]['result'])
        return result[1]

    def public(self):
        try:
            res=request.urlopen(self.url+'/facility')
        except error.HTTPError as e:
            res=e
        with res:return res.status,res.headers,res.read().decode()

    def test_profile(self):
        self.assertEqual(404,self.public()[0])
        source=self.save('9-1',self.body(dict(institutionId='private-number',name='기관 검수',address='비공개 주소',phone='02-000-0000')))
        page=dict(url='https://facility.example.test/info',title='요양시설 홈페이지',status='사용',contact='기관명·대표 전화')
        self.save('10-5',self.body(page))
        self.assertEqual(404,self.public()[0])
        approve=self.body({**page,'status':'공개 승인','institutionRecordId':source['id']})
        self.save('10-5',approve,'reader',403)
        self.save('10-5',self.body({**approve['values'],'institutionRecordId':99999}),status=400)
        self.save('10-5',self.body({**approve['values'],'url':'https://user:secret@example.test'}),status=400)
        saved=self.save('10-5',approve)
        status,headers,html=self.public()
        self.assertEqual(200,status)
        self.assertEqual('no-store',headers['cache-control'])
        for safe in ['기관 검수','02-000-0000',page['url']]:self.assertIn(safe,html)
        for hidden in ['비공개 주소','private-number','staff@example.test']:self.assertNotIn(hidden,html)
        self.save('9-1',self.body(dict(institutionId='private-2',name='미승인 이름',address='새 주소',phone='새 번호')))
        self.assertNotIn('미승인 이름',self.public()[2])
        self.db.execute("DELETE FROM staff_role WHERE staff_id='manager' AND role='pc_facility'")
        self.save('10-5',approve,status=403)
        self.db.execute("INSERT INTO staff_role VALUES ('manager','pc_facility')")
        self.save('10-5',self.body({**page,'status':'해제','publicationId':saved['id']}))
        self.assertEqual(404,self.public()[0])

    def test_patrol(self):
        register=self.body(dict(action='태그 등록',tag='ROUND-A-10',place='A동 입구'))
        self.save('10-8',register,'reader',403)
        registration=self.save('10-8',register)
        self.save('10-8',self.body(register['values']),status=400)
        scan=self.body(dict(action='순회 스캔',tag='ROUND-A-10',result='이상 없음'))
        self.save('10-8',self.body({**scan['values'],'place':'위조 위치'}),'reader',400)
        saved=self.save('10-8',scan,'reader')
        self.assertEqual((registration['id'],'A동 입구'),(saved['values']['등록 번호'],saved['values']['place']))
        self.assertIn(self.date,saved['values']['스캔 시각'])
        self.save('10-8',self.body(scan['values']),'reader',400)
        self.save('10-8',self.body(dict(action='태그 해제',tag='ROUND-A-10',result='이동')))
        self.save('10-8',self.body(scan['values']),'reader',400)
        self.save('10-8',self.body(register['values']),status=400)
        listing=self.code('reader','workspace.list',menu='10-8',**{'from':self.date,'to':self.date})
        self.assertEqual(1,sum(r['values']['action']=='순회 스캔' for r in listing[1]['result']['rows']))

    def test_subscription(self):
        values=dict(product='제품 A',amount=45000,evidence='수납확인 A',**{'from':'2026-10-01','until':'2026-12-31'})
        first=self.save('9-4',self.body(values,'2026-09-15'))
        self.save('9-4',self.body(values,'2026-09-16'),status=400)
        self.save('9-4',self.body({**values,'evidence':'기간 중복'},'2026-09-16'),status=400)
        second=self.save('9-4',self.body({**values,'from':'2027-01-01','until':'2027-03-31','evidence':'연장 증빙'},'2026-12-05'))
        for date,expected in [('2026-11-01',first),('2027-01-01',second)]:
            rows=self.code('manager','workspace.list',menu='9-4',**{'from':date,'to':date})[1]['result']['rows']
            self.assertEqual([expected['id']],[r['id'] for r in rows if '조회 종료일의 이용 상태' in r['values']])

if __name__=='__main__':
    unittest.main()
