import unittest
from urllib import parse,request
from authorization import FacilityServer


class MealAudit(FacilityServer):
    def test_attribution_correction_replay_and_review(self):
        day='2026-11-14'
        direct='/api/admissions/1/meals'
        actual=dict(status='provided',actualDiet='이전식',actualHelp='도움',intake='full',performer='assessor',proxyReason='수행 직원 요청')
        command=dict(meal='lunch',occurredAt=day+'T12:00:00+09:00',requestId='proxy-direct',**actual)
        self.assertEqual(403,self.http('meal_staff',direct,'POST',command)[0])
        grant=lambda:self.db.execute("INSERT INTO staff_role VALUES('meal_staff','pc_supervisor')")
        revoke=lambda:self.db.execute("DELETE FROM staff_role WHERE staff_id='meal_staff' AND role='pc_supervisor'")
        grant()
        self.assertEqual(400,self.http('meal_staff',direct,'POST',{**command,'proxyReason':''})[0])
        self.assertEqual(400,self.http('meal_staff',direct,'POST',{**command,'performer':'missing'})[0])
        created=self.http('meal_staff',direct,'POST',command)
        self.assertEqual(201,created[0],created)
        meal=created[1]['mealId']; path='/api/meals/'+str(meal)+'/corrections'
        self.assertEqual(created,self.http('meal_staff',direct,'POST',command))
        revoke()
        self.assertEqual(403,self.http('meal_staff',direct,'POST',command)[0]);grant()
        options=self.code('meal_staff','meal.batchOptions',date=day,meal='lunch')[1]['result']['options']
        plan=next(o['planItemId'] for o in options if o['admissionId']==1)
        record={**actual,'admissionId':1,'planItemId':plan,'occurredAt':day+'T12:30:00+09:00'}
        bulk=dict(date=day,meal='lunch',entries=[record],requestId='proxy-bulk')
        self.assertEqual(201,self.http('meal_staff','/api/meal-batch','POST',bulk)[0]);revoke()
        self.assertEqual(403,self.http('meal_staff','/api/meal-batch','POST',bulk)[0]);grant()

        def read(op,**args):
            body=self.code('meal_staff',op,**args)[1];self.assertEqual('success',body['status'],body);return body['result']
        info=read('meal.corrections',mealId=meal)['latest']
        self.assertEqual(('assessor','meal_staff','수행 직원 요청',1),tuple(info[k] for k in ['performer','recorder','proxyReason','revision']))
        current=read('review.day',residentId=1,date=day)
        read('review.confirmDay',residentId=1,date=day,expectedVersion='0',fingerprint=current['fingerprint'],confirmed=True,note='확인',requestId='sign')
        correction=dict(expectedRevision=1,actual={**actual,'actualDiet':'정정식'},reason='제공 내용 재확인',requestId='correct')
        self.assertEqual(403,self.http('reader',path,'POST',correction)[0])
        result=read('meal.correct',mealId=meal,**correction)
        self.assertEqual(2,result['revision'])
        self.assertEqual((200,result),self.http('meal_staff',path,'POST',correction))
        self.assertEqual(409,self.http('meal_staff',path,'POST',{**correction,'requestId':'stale'})[0])
        self.assertEqual('이전식',self.db.execute('SELECT actual_diet FROM meal_record WHERE id=?',(meal,)).fetchone()[0])
        evidence=read('meal.corrections',mealId=meal)
        self.assertEqual(('이전식','정정식','meal_staff','제공 내용 재확인'),(
            evidence['history'][0]['previous']['actualDiet'],evidence['history'][0]['actual']['actualDiet'],
            evidence['history'][0]['correctedBy'],evidence['history'][0]['reason']))
        revoke()
        self.assertEqual(403,self.http('meal_staff',path,'POST',correction)[0]);grant()
        # Revoking only the proxy grant denies direct, batch and correction receipts even with other rights preserved.
        self.db.execute("DELETE FROM role_permission WHERE role='pc_supervisor' AND permission='care.proxy'")
        for url,payload in [(path,correction),(direct,command),('/api/meal-batch',bulk)]:
            self.assertEqual(403,self.http('meal_staff',url,'POST',payload)[0])
        self.db.execute("INSERT INTO role_permission VALUES('pc_supervisor','care.proxy')")
        compared=read('meal.compare',groups=[dict(residents=[dict(residentId=1)],dates=dict(mode='dates',values=[day]),meals=['lunch'])])
        self.assertEqual('정정식',next(r for r in compared['items'][0]['stays'][0]['records'] if r['id']==meal)['actualDiet'])
        self.assertTrue(read('review.day',residentId=1,date=day)['changed'])
        self.assertEqual('재검토',next(d for d in read('review.month',residentId=1,month=day[:7])['days'] if d['date']==day)['status'])
        req=request.Request(self.url+'/pc/2-1-1/corrections?mealId='+str(meal),
            data=parse.urlencode(dict(mealId=meal,revision=2,status='not_provided',reason='미제공 확인',changeReason='일지 재확인',requestId='pc-revise')).encode(),
            headers={'origin':self.url,'cookie':'session='+self.sessions['meal_staff'],'accept':'text/html'})
        self.assertIn('일지 재확인',request.urlopen(req).read().decode())
        latest=read('meal.corrections',mealId=meal)['latest']
        self.assertEqual((3,None,None,'not_provided'),tuple(latest[k] for k in ['revision','performer','actualDiet','status']))

if __name__=='__main__':unittest.main()
