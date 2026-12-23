"""A local HTTP contract test of the outbound integrated-client request sequence."""
import hashlib,json,tempfile,threading,unittest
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
