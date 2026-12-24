# Connect an InstaBox computer

Totalbot supports an operator-controlled Linux worker setup without opening an inbound port. Existing VM required. Source: [InstaBox CLI](https://instabox.sh/docs/reference/cli), [persistent storage](https://instabox.sh/docs/concepts), [auto-pause](https://instabox.sh/docs/machines/auto-pause).

Prerequisites: a working Totalbot control-plane deployment over HTTPS; an authenticated InstaBox CLI on the operator's computer; a Linux VM you are authorized to operate. Create a machine only after reviewing the plan and compute cost. If needed, the documented CLI command is:

```sh
instabox create --name office-a --template agent-browser
```

Open the signed-in control plane > account menu > Computer > Create enrollment code. From a checkout of this repository, run:

```sh
python tools/instabox/setup.py --machine office-a --origin https://YOUR-TOTALBOT-HOST --enroll
```

This previews the setup and performs **no provider calls**. When ready, append `--apply` and paste the one-use code at the local masked prompt. The command copies three version-controlled Python files, sets up private persistent storage, enrolls through outbound HTTPS, and polls for 30 seconds. It never creates or publishes a machine, changes its billing plan, or opens a public port. The enrollment is passed through CLI stdin rather than command arguments; as with any remote machine, the provider is in the trust boundary. Do not paste it into a chat or log.

For a subsequent bounded poll window (up to 1800 seconds, not an always-on paid process):

```sh
python tools/instabox/setup.py --machine office-a --origin https://YOUR-TOTALBOT-HOST --apply --seconds 600
```

The documented InstaBox exec call wakes a paused machine. The worker runs only in explicitly requested windows. There is no unattended paid wake or unbounded loop. Optional owner-click wake is available after setup; see below. The fresh registration remains in the VM's private directory outside the allowed workspace. Verify Machine status/heartbeat in the control-plane Computer inbox. Prompt the bot for a file operation, approve exact input, and rerun a worker window to process it.

Device credentials expire after 24 hours. The owner can use Computer > Re-enroll / replace device after finishing/cancelling outstanding jobs. It revokes the old device. Repeat the existing-machine setup with --enroll --replace-device --apply to install the new credential atomically. Automated renewal, app execution approvals, cloud deployment and production browser isolation are not complete. Stop on ambiguous enrollment, not a blind retry. No InstaBox VM or Vercel project has been created or authenticated in our local tests.

Tests: `python -B -m unittest discover -s tools/instabox -v` (no network or provider calls), and `cd tools/totalbot-spike && python -B -m unittest -v` (synthetic loopback only).

## Optional one-click wake from the app

For a one-company deployment, set these **server-only** deployment environment variables:

- `TOTALBOT_INSTABOX_OWNER_ID`: the enrolled owner's exact Better Auth User.id (not email).
- `TOTALBOT_INSTABOX_MACHINE_ID`: existing enrolled Linux machine ID (m_…), not display name.
- `INSTABOX_API_KEY`: private server-side key with the necessary machine execution/lifecycle scope. Keep it out of chat, Git and client env.
- `BETTER_AUTH_URL`: deployed HTTPS origin.

Configure these only for the approved workspace/machine. With approved queued work, the owner can click **Wake & process approved work**, confirm potential compute usage, and trigger one bounded 30-second worker window. The server fixes the exact provider URL and command argv; no model or browser can choose a machine or command. It attempts start only after the provider explicitly says the first exec could not run because the machine was not running; start has an idempotency key and operation status is checked before dispatch. It never retries ambiguous exec failures. The database reserves a two-minute cooldown and rejects absent/expired machines, no queued work or already active jobs. An uncertain response is not proof of success; inspect the Computer inbox before retrying.

API shapes were verified against the [official exec contract](https://instabox.sh/docs/api/commands) and [lifecycle contract](https://instabox.sh/docs/api/lifecycle). Provider calls were mocked locally; no real VM was woken or provisioned. The operator CLI remains the no-key-in-control-plane option.

## Protected Vercel previews

For a private QA deployment protected by Vercel Authentication, use a project-scoped Protection Bypass for Automation secret with the worker environment variables `TOTALBOT_VERCEL_PROTECTION_BYPASS` and `TOTALBOT_VERCEL_BYPASS_ORIGIN` (the exact HTTPS control origin). Enter the secret privately; never put it in Git, an argument, a URL, or a log. The worker refuses mismatched origins and redirects. Remove the temporary bypass after QA.
