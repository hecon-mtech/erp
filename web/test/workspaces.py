"""Exercise each enabled menu over HTTP, the actual QuickJS transport, and the PC routes."""
import itertools
import json
import unittest
from urllib import parse,request
from authorization import FacilityServer, WEB
import clinical_fixtures, operations_fixtures, admin_fixtures

DATE='2026-11-14'
HELD={'7-4','7-5','8-4','10-1','11-1','11-6'}
SPECIAL={'1-1','1-2','1-3','1-4','1-5','1-8','1-9','1-10','2-1-1','3-4'}


class Workspaces(FacilityServer):
    def test_complete_catalog(self):
        self.db.execute("INSERT INTO staff_role VALUES ('reader','pc_demo')")
        status, schema=self.http('reader','/api/pc-workspaces')
        self.assertEqual(200,status)
        menus={d['code']:d for d in schema['menus']}
        all_codes={m['code'] for g in json.loads((WEB/'src/lib/pc/menu.json').read_text()) for m in g['menus']}
        self.assertEqual(all_codes-HELD-SPECIAL,set(menus))
        self.assertEqual(schema,self.code('reader','workspace.schema')[1]['result'])
        seq=itertools.count()
        query={'from':DATE,'to':DATE}
        def record(code,values):
            menu=menus[code]
            body=dict(date=DATE,values=values,requestId='menu-contract-'+str(next(seq)))
            if menu['subject']!='facility':body['subjectId']='1' if menu['subject']=='resident' else 'reader'
            path='/api/pc-workspaces/'+code+'/records'
            result=self.code('reader','workspace.record',menu=code,**body)[1]
            self.assertEqual('success',result['status'],(code,result,body))
            self.assertEqual((201,result['result']),self.http('reader',path,'POST',body))
            # Resubmit through the native HTML action with the same receipt. The saved row must stay unique.
            form={'date':DATE,'requestId':body['requestId'],**{'field.'+k:v for k,v in values.items()}}
            if 'subjectId' in body:form['subjectId']=body['subjectId']
            req=request.Request(self.url+'/pc/'+code+'?/record',data=parse.urlencode(form).encode(),headers={
                'accept':'text/html','origin':self.url,'cookie':'session='+self.sessions['reader']})
            with request.urlopen(req) as received:self.assertIn('date='+DATE,received.url)
            return result['result']['id']

        ctx={'record':record}
        for code,m in menus.items():
            if not m.get('fields'):continue
            defaults={'date':DATE,'number':1,'time':'10:00'}
            values={f['key']: (f.get('options') or [defaults.get(f['type'],'검수 '+f['label'])])[0]
                    for f in m['fields'] if f.get('required',True)}
            for module in [clinical_fixtures,operations_fixtures,admin_fixtures]:
                values=module.fixture(code,values,ctx)
            ctx[code]=record(code,values)
        for kind in ['외부 진료','욕창 간호']:
            record('3-1',dict(time='12:30',kind=kind,outcome='제공',provider='검수 기관',**self.nursing_details(menus['3-1'])))
        for code,m in menus.items():
            path='/api/pc-workspaces/'+code+'/records'
            api=self.http('reader',path+'?'+parse.urlencode(query))
            reply=self.code('reader','workspace.list',menu=code,**query)[1]
            self.assertEqual('success',reply['status'],(code,reply))
            self.assertEqual((200,reply['result']),api)
            self.assertTrue(api[1]['rows'],(code,'원기록 반영 결과 없음'))
            if m.get('sources'):
                marks=','.join('?' for _ in m['sources'])
                ids={r[0] for r in self.db.execute('SELECT id FROM pc_record WHERE menu_code IN ('+marks+')',m['sources'])}
                self.assertTrue(any(r['id'] in ids for r in api[1]['rows']),(code,'원기록 번호 불일치'))
            else:self.assertIn(ctx[code],[r['id'] for r in api[1]['rows']],code)
            html=request.urlopen(request.Request(self.url+'/pc/'+code+'?date='+DATE,headers={'cookie':'session='+self.sessions['reader']})).read().decode()
            self.assertIn(m['title'],html)
            if m.get('fields'):self.assertIn('?/record',html)
            else:self.assertNotIn('?/record',html)
        self.assertEqual([],self.db.execute('PRAGMA foreign_key_check').fetchall())
        print('PC workspace contracts:',len(menus),'menus,',sum(bool(m.get('fields')) for m in menus.values()),'entry menus')
    def nursing_details(self,menu):
        return {f['key']:(f.get('options') or ['검수'])[0] for f in menu['fields']
                if f.get('required',True) and f['key'] not in {'time','kind','outcome','provider'}}

if __name__=='__main__':unittest.main()
