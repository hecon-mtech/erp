"""PC Code Mode, decoded QR, separate mobile server, object storage and authenticated readback."""
import base64
import json
import os
import tempfile
import socket
import subprocess
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib import error, parse, request
from unittest.mock import patch
from authorization import FacilityServer, WEB

class Objects(BaseHTTPRequestHandler):
    def do_PUT(self):
        self.server.captions[parse.urlsplit(self.path).path]=self.headers.get("x-amz-meta-caption","")
        self.server.objects[parse.urlsplit(self.path).path] = self.rfile.read(int(self.headers['Content-Length']))
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        url=parse.urlsplit(self.path)
        query=parse.parse_qs(url.query)
        if 'list-type' in query:
            prefix=query['prefix'][0]
            keys=[p.split('/',2)[-1] for p in self.server.objects]
            data=('<ListBucketResult>'+''.join('<Contents><Key>'+k+'</Key></Contents>' for k in keys if k.startswith(prefix))+'</ListBucketResult>').encode()
        elif url.path not in self.server.objects:
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b'<Error><Code>NoSuchKey</Code></Error>')
            return
        else:
            data=self.server.objects[url.path]
        self.send_response(200)
        if url.path in self.server.captions:
            self.send_header('x-amz-meta-caption',self.server.captions[url.path])
        self.send_header('Content-Length' , str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_): pass

class Evidence(FacilityServer):
    @classmethod
    def setUpClass(cls):
        store = ThreadingHTTPServer(('127.0.0.1', 0), Objects)
        store.objects = {}
        store.captions = {}
        threading.Thread(target=store.serve_forever, daemon=True).start()
        cls.addClassCleanup(store.server_close)
        cls.addClassCleanup(store.shutdown)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        cls.mobile = f'http://127.0.0.1:{port}'
        tmp=tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        env=dict(AWS_ACCESS_KEY_ID='test', AWS_SECRET_ACCESS_KEY='test',
            AWS_ENDPOINT_URL_S3=f'http://127.0.0.1:{store.server_port}', MTECH_MOBILE_URL=cls.mobile,
            MTECH_FACILITY_ID='test',MTECH_CAPTURE_SECRET='t'*40)
        with patch.dict(os.environ,env):
            super().setUpClass()
        proc=subprocess.Popen(['node',WEB.parent/'mobile/build/index.js'],cwd=tmp.name,stdout=subprocess.DEVNULL,
            env={**os.environ,**env,'PORT':str(port),'HOST':'127.0.0.1','ORIGIN':cls.mobile})
        cls.addClassCleanup(proc.wait)
        cls.addClassCleanup(proc.terminate)
        for _ in range(100):
            try:
                request.urlopen(cls.mobile,timeout=1).close()
                break
            except OSError: time.sleep(.05)

    def raw(self,url,headers=None,body=None):
        try: res=request.urlopen(request.Request(url, headers=headers or {}, data=body),timeout=20)
        except error.HTTPError as e: res=e
        with res: return res.status,res.read()

    def test_capture(self):
        base='/api/residents/1/evidence'
        pc={'Cookie':'session='+self.sessions['meal_staff']}
        self.assertEqual(401,self.raw(self.url+base+'/qr')[0])
        self.assertEqual(403,self.raw(self.url+base+'/qr',{'Cookie':'session='+self.sessions['reader']})[0])
        status,answer=self.code('meal_staff','evidence.profile',residentId=1)
        self.assertEqual(200,status)
        status,image=self.raw(self.url+answer['result']['qrPath'],pc)
        self.assertEqual(200,status)
        decode="const p=require('pngjs').PNG.sync.read(require('fs').readFileSync(0));process.stdout.write(require('jsqr')(new Uint8ClampedArray(p.data),p.width,p.height).data)"
        link=subprocess.check_output(['node','-e',decode],cwd=WEB,input=image).decode()
        token=parse.parse_qs(parse.urlsplit(link).fragment)['capture'][0]
        self.assertEqual(self.mobile+'/',link.split('#')[0])
        h={'Authorization':'Bearer '+token,'Idempotency-Key':'evidence-test-photo-1','Content-Type':'application/octet-stream'}
        upload=self.mobile+'/api/capture'
        self.assertEqual({'residentId':1},json.loads(self.raw(upload,h)[1]))
        pixel=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=')
        self.assertEqual(415,self.raw(upload,h,b'bad')[0])
        h['x-photo-caption']=parse.quote('입소 동의서 첫 장')
        status,saved=self.raw(upload,h,pixel)
        self.assertEqual(201,status,saved)
        self.assertEqual((201,saved),self.raw(upload,h,pixel))
        photos=self.code('reader','evidence.photos',residentId=1)[1]['result']['photos']
        self.assertEqual(1,len(photos))
        path=photos[0]['src']
        with request.urlopen(request.Request(self.url+path,headers=pc)) as res:
            self.assertEqual('입소 동의서 첫 장',parse.unquote(res.headers['x-photo-caption']))
        self.assertEqual(401,self.raw(self.url+path+'/description',{'Origin':self.url},b'')[0])
        status,caption=self.raw(self.url+path+'/description',{**pc,'Origin':self.url},b'')
        self.assertEqual(200,status)
        self.assertIn('1픽셀',json.loads(caption)['description'])
        self.assertEqual((200,pixel),self.raw(self.url+path,pc))
        self.assertEqual(404,self.raw(self.url+path.replace('residents/1','residents/2'),pc)[0])
        self.assertEqual(401,self.raw(self.url+path)[0])
        h['Authorization']='Bearer '+token.replace(token.split('.')[1], '99', 1)
        self.assertEqual(403,self.raw(upload,h,pixel)[0])

if __name__=='__main__': unittest.main()
