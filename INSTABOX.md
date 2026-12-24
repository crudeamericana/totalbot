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

The documented InstaBox exec call wakes a paused machine. The worker will not run outside those explicitly requested windows; no automatic provider wake or unbounded loop is implemented. The fresh registration remains in the VM's private directory outside the allowed workspace. Verify Machine status/heartbeat in the control-plane Computer inbox. Prompt the bot for a file operation, approve exact input, and rerun a worker window to process it.

Device credentials expire after 24 hours. The owner can use Computer > Re-enroll / replace device after finishing/cancelling outstanding jobs. It revokes the old device. Repeat the existing-machine setup with --enroll --replace-device --apply to install the new credential atomically. Automated renewal, app execution approvals, cloud deployment and production browser isolation are not complete. Stop on ambiguous enrollment, not a blind retry. No InstaBox VM or Vercel project has been created or authenticated in our local tests.

Tests: `python -B -m unittest discover -s tools/instabox -v` (no network or provider calls), and `cd tools/totalbot-spike && python -B -m unittest -v` (synthetic loopback only).
