# totalbot outbound-computer local protocol spike (not production)

Run: `cd tools/totalbot-spike && python -B -m unittest -v`.

This deliberately isolated demo proves one-use enrollment, tenant/device-scoped
durable leasing, status/event persistence, replay collision rejection, a bounded
file-only worker over outbound HTTP, queued cancellation, and safe failure on
lost leases. It never contacts cloud vendors. SQLite + loopback HTTP are test
adapters; production requires Postgres transactions, TLS, scoped expiring device
credentials, authenticated roster integration, audited approvals, signed
object-store artifacts, quotas and hard worker sandbox isolation. Do not expose
this demo publicly or wire a model to it. Running cancellation does not undo an
already-started file operation, and external actions and arbitrary shell are
intentionally absent. No customer deployment has been provisioned.

Upstream baseline reviewed: ComposioHQ/botstack commit 266f90910c7ebfc5b3aed2bf8eb16ba3d71c7a4b (MIT). This standalone addition is not an imported upstream application. Tests also demonstrate immutable payload approval and a 20-job queue cap; the cap is not usage metering.
