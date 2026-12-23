import json, tempfile, threading, unittest
from pathlib import Path
from control import Control, Rejected, serve, digest
from worker import post, once

class ProtocolTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.root=Path(self.tmp.name)
        self.control=Control(self.root/"queue.db")
        self.server=serve(self.control)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
        self.url="http://127.0.0.1:"+str(self.server.server_port)
        self.a=post(self.url,"/enroll",self.control.provision("A"),{})["token"]
        self.b=post(self.url,"/enroll",self.control.provision("B"),{})["token"]
        (self.root/"workspace").mkdir()
    def tearDown(self):
        self.server.shutdown();self.server.server_close();self.thread.join();self.tmp.cleanup()
    def job(self,idem="x",path="result.txt"):
        return self.control.create("A","owner","boss",idem,{"op":"write_file","path":path,"text":"proof"})
    def test_outbound_worker_artifact_reconnect_and_tenant_scope(self):
        j=self.job();self.assertEqual(j,self.job())
        self.assertFalse(once(self.url,self.b,self.root/"workspace"))
        self.assertTrue(once(self.url,self.a,self.root/"workspace"))
        final=Control(self.root/"queue.db").status("A",j)
        self.assertEqual(final["state"],"succeeded")
        self.assertEqual(json.loads(final["result"])["bytes"],5)
        self.assertEqual((self.root/"workspace/result.txt").read_text(),"proof")
        with self.assertRaises(Rejected): self.control.status("B",j)
    def test_stranger_cancel_expiry_and_traversal(self):
        with self.assertRaises(Rejected): self.control.create("A","stranger","stranger","bad",{"op":"write_file","path":"x"})
        j=self.job();self.control.cancel("A",j,"boss");self.assertFalse(once(self.url,self.a,self.root/"workspace"))
        j=self.job("escape","../escaped");self.assertTrue(once(self.url,self.a,self.root/"workspace"))
        self.assertEqual(self.control.status("A",j)["state"],"failed");self.assertFalse((self.root/"escaped").exists())
        j=self.job("expired");self.control.lease(self.a,ttl=-1);self.assertIsNone(self.control.lease(self.a))
        self.assertEqual(self.control.status("A",j)["state"],"failed")
    def test_approval_binds_exact_payload_and_never_runs_early(self):
        payload={"op":"write_file","path":"approval.txt","text":"approved"}
        j=self.control.create("A","requester","roster","approval",payload,require_approval=True)
        self.assertFalse(once(self.url,self.a,self.root/"workspace"))
        h=digest(json.dumps(payload,sort_keys=True,separators=(",",":")))
        with self.assertRaises(Rejected): self.control.approval("B",j,"owner","boss",h,True)
        with self.assertRaises(Rejected): self.control.approval("A",j,"owner","boss","wrong",True)
        self.control.approval("A",j,"owner","boss",h,True)
        self.assertTrue(once(self.url,self.a,self.root/"workspace"))
        self.assertEqual(self.control.status("A",j)["state"],"succeeded")
        with self.assertRaises(Rejected): self.control.approval("A",j,"owner","boss",h,True)
    def test_active_job_cap(self):
        for i in range(20): self.job(str(i))
        with self.assertRaises(Rejected): self.job("overflow")
    def test_idempotency_collision_and_one_time_enrollment(self):
        self.job()
        with self.assertRaises(Rejected): self.job(path="different.txt")
        token=self.control.provision("C");self.control.enroll(token)
        with self.assertRaises(Rejected):self.control.enroll(token)
if __name__=="__main__":unittest.main()
