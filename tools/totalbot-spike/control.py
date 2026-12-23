"""Local protocol proof, not a production control plane. Loopback only."""
import hashlib, hmac, json, secrets, sqlite3, time, uuid
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

STATES = frozenset(("queued","leased","running","waiting_approval","succeeded","failed","cancelled"))
TERMINAL = {"succeeded","failed","cancelled"}
ALLOWED = {"write_file","read_file","sha256"}
def digest(token): return hashlib.sha256(token.encode()).hexdigest()
def ident(): return uuid.uuid4().hex
class Rejected(Exception):
    pass

class Control:
    def __init__(self, path):
        self.path = path
        with self.tx() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS computers(company TEXT PRIMARY KEY, enrollment TEXT UNIQUE, token TEXT UNIQUE, heartbeat REAL, disabled INT NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, company TEXT NOT NULL, requester TEXT NOT NULL, idem TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL, lease TEXT, expiry REAL, attempts INT NOT NULL DEFAULT 0, result TEXT, UNIQUE(company,idem));
            CREATE TABLE IF NOT EXISTS approvals(job TEXT PRIMARY KEY, company TEXT NOT NULL, payload_hash TEXT NOT NULL, expires REAL NOT NULL, decision TEXT, approver TEXT);
            CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, job TEXT, state TEXT NOT NULL, time REAL NOT NULL);
            """)
    @contextmanager
    def tx(self):
        db=sqlite3.connect(self.path,timeout=5,isolation_level=None)
        db.row_factory=sqlite3.Row
        try:
            db.execute("BEGIN IMMEDIATE")
            yield db
            db.commit()
        except:
            db.rollback()
            raise
        finally: db.close()
    def provision(self, company):
        token=secrets.token_urlsafe(32)
        with self.tx() as d:
            d.execute("INSERT INTO computers(company,enrollment) VALUES(?,?)",(company,digest(token)))
        return token
    def enroll(self, token):
        auth=secrets.token_urlsafe(32)
        with self.tx() as d:
            row=d.execute("SELECT company FROM computers WHERE enrollment=? AND disabled=0",(digest(token),)).fetchone()
            if not row: raise Rejected("invalid enrollment")
            d.execute("UPDATE computers SET enrollment=NULL,token=?,heartbeat=? WHERE company=?",(digest(auth),time.time(),row["company"]))
        return auth
    def company(self,d,token):
        row=d.execute("SELECT company FROM computers WHERE token=? AND disabled=0",(digest(token),)).fetchone()
        if not row: raise Rejected("invalid device")
        return row["company"]
    def event(self,d,j,state): d.execute("INSERT INTO events(job,state,time) VALUES(?,?,?)",(j,state,time.time()))
    def create(self,company,requester,role,idem,payload,require_approval=False):
        # Caller identity/role must come from trusted auth integration, never request arguments in production.
        if role not in {"boss","gm","roster"}: raise Rejected("not authorized")
        if payload.get("op") not in ALLOWED: raise Rejected("operation not permitted")
        if not isinstance(payload.get("path"),str) or not idem: raise Rejected("invalid payload")
        if len(json.dumps(payload))>65536: raise Rejected("payload too large")
        canonical=json.dumps(payload,sort_keys=True,separators=(",",":"))
        with self.tx() as d:
            machine=d.execute("SELECT disabled FROM computers WHERE company=?",(company,)).fetchone()
            if not machine or machine["disabled"]: raise Rejected("machine unavailable")
            old=d.execute("SELECT * FROM jobs WHERE company=? AND idem=?",(company,idem)).fetchone()
            if old:
                if old["requester"]!=requester or old["payload"]!=canonical or bool(d.execute("SELECT 1 FROM approvals WHERE job=?",(old["id"],)).fetchone())!=require_approval: raise Rejected("idempotency collision")
                return old["id"]
            if d.execute("SELECT COUNT(*) FROM jobs WHERE company=? AND state NOT IN ('succeeded','failed','cancelled')",(company,)).fetchone()[0]>=20: raise Rejected("active jobs cap")
            j=ident(); state="waiting_approval" if require_approval else "queued"
            d.execute("INSERT INTO jobs(id,company,requester,idem,payload,state) VALUES(?,?,?,?,?,?)",(j,company,requester,idem,canonical,state))
            if require_approval:
                d.execute("INSERT INTO approvals(job,company,payload_hash,expires) VALUES(?,?,?,?)",(j,company,digest(canonical),time.time()+900))
            self.event(d,j,state)
            return j
    def approval(self,company,j,approver,role,expected_hash,approve):
        if role not in {"boss","gm"}: raise Rejected("not authorized")
        with self.tx() as d:
            row=d.execute("SELECT a.*,j.payload,j.state,j.requester FROM approvals a JOIN jobs j ON a.job=j.id WHERE a.company=? AND a.job=?",(company,j)).fetchone()
            if not row or row["decision"] or row["expires"]<=time.time() or row["state"]!="waiting_approval": raise Rejected("invalid approval")
            if row["requester"]==approver: raise Rejected("independent approver required by local proof")
            if expected_hash!=row["payload_hash"] or expected_hash!=digest(row["payload"]): raise Rejected("payload mismatch")
            decision="approved" if approve else "rejected"
            state="queued" if approve else "cancelled"
            d.execute("UPDATE approvals SET decision=?,approver=? WHERE job=?",(decision,approver,j))
            d.execute("UPDATE jobs SET state=? WHERE id=?",(state,j))
            self.event(d,j,state)
    def lease(self,token,ttl=45):
        with self.tx() as d:
            company=self.company(d,token); now=time.time()
            d.execute("UPDATE computers SET heartbeat=? WHERE company=?",(now,company))
            expired=d.execute("SELECT id FROM jobs WHERE company=? AND state IN ('leased','running') AND expiry<=?",(company,now)).fetchall()
            for row in expired:
                # No replay of uncertain side effects. Explicit terminal failure visible to operator.
                d.execute("UPDATE jobs SET state='failed',lease=NULL,result=? WHERE id=?",('{"reason":"worker lease expired; reconcile before retry"}',row["id"]))
                self.event(d,row["id"],"failed")
            row=d.execute("SELECT id,payload FROM jobs WHERE company=? AND state='queued' ORDER BY rowid LIMIT 1",(company,)).fetchone()
            if not row: return None
            lease=secrets.token_urlsafe(32)
            d.execute("UPDATE jobs SET state='leased',lease=?,expiry=?,attempts=attempts+1 WHERE id=?",(digest(lease),now+ttl,row["id"]))
            self.event(d,row["id"],"leased")
            return {"id":row["id"],"lease":lease,"payload":json.loads(row["payload"])}
    def update(self,token,j,lease,action,result=None):
        with self.tx() as d:
            company=self.company(d,token)
            row=d.execute("SELECT * FROM jobs WHERE id=? AND company=?",(j,company)).fetchone()
            if not row or not row["lease"] or not hmac.compare_digest(row["lease"],digest(lease)): raise Rejected("invalid lease")
            if row["state"] in TERMINAL:
                if row["state"]==action and row["result"]==json.dumps(result,sort_keys=True): return
                raise Rejected("terminal")
            if row["expiry"]<=time.time(): raise Rejected("expired lease")
            if action=="running" and row["state"]=="leased":
                d.execute("UPDATE jobs SET state='running',expiry=? WHERE id=?",(time.time()+45,j))
            elif action=="heartbeat" and row["state"] in ("running","leased"):
                d.execute("UPDATE jobs SET expiry=? WHERE id=?",(time.time()+45,j)); return
            elif action in {"succeeded","failed"} and row["state"]=="running":
                if len(json.dumps(result))>65536: raise Rejected("result too large")
                d.execute("UPDATE jobs SET state=?,result=? WHERE id=?",(action,json.dumps(result,sort_keys=True),j))
            else: raise Rejected("invalid transition")
            self.event(d,j,action)
    def status(self,company,j):
        with self.tx() as d:
            row=d.execute("SELECT id,state,result,attempts FROM jobs WHERE id=? AND company=?",(j,company)).fetchone()
            if not row: raise Rejected("not found")
            return dict(row)
    def cancel(self,company,j,role):
        if role not in {"boss","gm"}: raise Rejected("not authorized")
        with self.tx() as d:
            row=d.execute("SELECT state FROM jobs WHERE id=? AND company=?",(j,company)).fetchone()
            if not row: raise Rejected("not found")
            if row["state"] in TERMINAL:return
            d.execute("UPDATE jobs SET state='cancelled' WHERE id=?",(j,))
            self.event(d,j,"cancelled")

def serve(control):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*_): pass
        def do_POST(self):
            try:
                if int(self.headers.get("Content-Length","0"))>65536: raise Rejected("too large")
                data=json.loads(self.rfile.read(int(self.headers.get("Content-Length","0"))))
                token=self.headers.get("Authorization","").removeprefix("Bearer ")
                if self.path=="/enroll": out={"token":control.enroll(token)}
                elif self.path=="/lease": out={"job":control.lease(token)}
                elif self.path=="/update":
                    control.update(token,data["id"],data["lease"],data["action"],data.get("result"));out={"ok":True}
                else: raise Rejected("invalid endpoint")
                body=json.dumps(out).encode();self.send_response(200)
            except (Rejected,ValueError,KeyError,TypeError):
                body=b'{"error":"request rejected"}';self.send_response(400)
            self.send_header("Content-Type","application/json")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers();self.wfile.write(body)
    return ThreadingHTTPServer(("127.0.0.1",0),Handler)
