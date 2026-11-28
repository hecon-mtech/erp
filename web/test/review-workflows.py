from authorization import FacilityServer
import unittest

class ReviewWorkflows(FacilityServer):
    def test_correction_and_archived_copy(self):
        self.db.execute("INSERT INTO staff_role VALUES ('manager','pc_demo')")
        day='2026-11-14'
        date=dict(residentId=1,date=day)
        for code in ['admissions_clerk','care_worker']:
            self.db.execute("INSERT INTO staff_role VALUES ('manager',?)",(code,))
        # Isolate a one-day stay for month closing.
        resident=self.http('manager','/api/residents','POST',dict(name='보관검수',birthDate='1940-01-02',requestId='create'))[1]['residentId']
        date['residentId']=resident
        start=self.code('manager','admit',residentId=resident,admittedAt=day+'T00:00:00+09:00',requestId='stay')[1]['result']['admissionId']
        self.code('manager','discharge',admissionId=start,dischargedAt=day+'T23:59:59+09:00',requestId='leave')
        body=dict(date=day,subjectId=str(resident),values=dict(time='10:00',service='이동',outcome='제공',count=1,
                  observation='산책 동행'),performer='reader',proxyReason='현장 직원 요청',requestId='source')
        path='/api/pc-workspaces/2-1/records'
        self.assertEqual(403,self.http('meal_staff',path,'POST',body)[0])
        result=self.http('manager',path,'POST',body)
        self.assertEqual(201,result[0]);entry=result[1]['id']
        route=path+'/'+str(entry)+'/corrections'
        daily=self.code('manager','review.day',**date)[1]['result']
        signed=dict(**date,confirmed=True,expectedVersion='0',fingerprint=daily['fingerprint'],note='산책 확인',requestId='sign')
        self.assertEqual('success',self.code('manager','review.confirmDay',**signed)[1]['status'])
        month=self.code('manager','review.month',residentId=resident,month='2026-11')[1]['result']
        archived=self.code('manager','review.closeMonth',residentId=resident,month='2026-11',
            expectedVersion='0',fingerprint=month['fingerprint'],requestId='close')[1]['result']['reportId']
        old=self.code('manager','review.archive',reportId=archived)[1]['result']
        self.assertEqual('reader',old['snapshot']['days'][0]['source']['events'][0]['values']['performer'])
        correction=dict(values=body['values'],cancelled=True,reason='중복 사건 기록',expectedRevision=1,requestId='cancel')
        self.assertEqual(200,self.http('manager',route,'POST',correction)[0])
        edited=self.code('manager','review.day',**date)[1]['result']
        self.assertTrue(edited['changed'])
        self.assertEqual([],edited['source']['events'])
        self.assertEqual(old,self.code('manager','review.archive',reportId=archived)[1]['result'])
        e=self.code('manager','review.confirmDay',**{**signed,'requestId':'stale'})[1]
        self.assertEqual('error',e['status'])
        self.assertEqual(409,self.http('manager',route,'POST',{**correction,'requestId':'stale-edit'})[0])
        self.assertEqual([],self.http('manager','/api/pc-workspaces/2-10/records?from='+day+'&to='+day+
                                      '&subjectId='+str(resident))[1]['rows'])
        self.assertEqual([],self.db.execute('PRAGMA foreign_key_check').fetchall())

if __name__=='__main__':unittest.main()
