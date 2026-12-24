"""A local HTTP contract test of the outbound integrated-client request sequence."""
import hashlib,json,os,tempfile,threading,unittest
from unittest.mock import patch, MagicMock
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from next_worker import once, call
class WorkerClientTest(unittest.TestCase):
    def test_https_boundary_and_outbound_job(self):
        observed=[]
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*_):pass
            def do_POST(self):
                body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                observed.append((self.path,self.headers.get("Authorization"),body))
                out={"job":{"id":"j","lease":"l","payload":{"op":"write_file","path":"proof.txt","text":"hello"}}} if body["action"]=="lease" else {"ok":True}
                data=json.dumps(out).encode();self.send_response(200);self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
        with tempfile.TemporaryDirectory() as root:
            server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                self.assertTrue(once("http://127.0.0.1:"+str(server.server_port),"test",root))
                self.assertEqual(Path(root,"proof.txt").read_text(),"hello")
                self.assertEqual([x[2]["action"] for x in observed],["lease","running","succeeded"])
                self.assertTrue(all(x[0]=="/api/computer/worker" for x in observed))
                self.assertEqual(observed[-1][2]["result"]["sha256"],hashlib.sha256(b"hello").hexdigest())
                with self.assertRaises(ValueError):call("http://example.test","test",{"action":"lease"})
            finally:server.shutdown();server.server_close();thread.join()

    def test_vercel_bypass_exact_https_origin_only(self):
        origin="https://qa.example.test"
        secret="a"*32
        env={"TOTALBOT_VERCEL_PROTECTION_BYPASS":secret,
             "TOTALBOT_VERCEL_BYPASS_ORIGIN":origin}
        with patch.dict(os.environ,env,clear=True), patch("next_worker.urllib.request.build_opener") as opener:
            response=MagicMock()
            response.__enter__.return_value.read.return_value=b'{"job":null}'
            opener.return_value.open.return_value=response
            self.assertEqual(call(origin,"test",{"action":"lease"}),{"job":None})
            request=opener.return_value.open.call_args.args[0]
            self.assertEqual(request.get_header("X-vercel-protection-bypass"),secret)
            self.assertEqual(request.get_header("Authorization"),"Bearer test")
            for other in ("https://other.example.test","http://127.0.0.1","https://qa.example.test/other"):
                with self.assertRaises(ValueError):call(other,"test",{"action":"lease"})
            self.assertEqual(opener.call_count,1)
        with patch.dict(os.environ,{"TOTALBOT_VERCEL_PROTECTION_BYPASS":secret},clear=True):
            with self.assertRaises(ValueError):call(origin,"test",{"action":"lease"})
        with patch.dict(os.environ,{"TOTALBOT_VERCEL_PROTECTION_BYPASS":"bad\nheader",
                                  "TOTALBOT_VERCEL_BYPASS_ORIGIN":origin},clear=True):
            with self.assertRaises(ValueError):call(origin,"test",{"action":"lease"})
