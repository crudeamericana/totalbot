# Start here

**Already have a running ZipBot website?** Sign in and click **Start ZipBot**. No model, computer or email setup is needed in the web app to begin chatting, as long as your install already has model access. Connect optional tools through **Account → Get started**.

**Installing ZipBot yourself?** Use the guided wizard below. It is a developer setup today; a downloadable one-click desktop installer will come later.

Download/clone ZipBot, install Python 3.10+, Node 26.15+, pnpm 12.29, and run from its folder:

```sh
python setup.py
```

On Windows prefer WSL Linux for the local worker. The wizard is interactive and re-runnable; `python setup.py --dry-run` performs no calls or writes.

## Control plane

- **Vercel (default):** install Git and [GitHub CLI](https://cli.github.com/). The bundled ZipBot installer (derived from Botstack) signs into GitHub and Vercel using their official interactive authentication, creates your own private repository and Vercel project, and connects Postgres and Redis. You do **not** need a pre-created Vercel project. Choose a fresh project name; do not reuse a production/customer database. Read provider terms, costs and runtime support. The upstream installer offers existing database URLs or marketplace provisioning, and lets you skip Composio completely unless you choose Slack. The wizard invokes the imported ZipBot source template, not the stock Botstack repository. On rerun it uses the installer state in the destination folder (default sibling `totalbot-install`, override with `--dir PATH`), and will stop on incompatible ownership rather than take over an unrelated project.
- **Local (development):** no Vercel or InstaBox login required. Choose **docker** (recommended if Docker with Compose is installed and running) and the wizard generates private credentials, starts its own loopback-only pgvector/Postgres and Redis stores, and waits for health. Or choose **existing** to supply your own dedicated running Postgres/Redis. Either option needs your AI Gateway API key. Composio is optional; press Enter to skip it. Local development starts with web chat only. With confirmation the wizard installs locked dependencies, generates Prisma, migrates the dedicated database, and starts Next bound to loopback. It creates a private ignored .env if absent, never overwrites it. Existing private .env is reused; verify it before migration. On Linux, restrict a preexisting .env with chmod 600 .env. Use `python setup.py --stop-local` to stop only this installation’s Docker stores without deleting volumes or credentials. The wizard never adopts a remote Docker daemon, never replaces an existing .env, and refuses mismatched storage configuration. To prevent accidental migration of another database, the wizard uses reviewed values from its private .env rather than ambient database variables, and stops if an unreviewed .env.local override exists. Docker prerequisites: [official install guide](https://docs.docker.com/get-docker/). Database and Redis ports bind 127.0.0.1 using random credentials; a local Docker daemon administrator can inspect its container configuration. Vercel-specific queues/channels are not certified locally. The Docker path has mocked orchestration checks; a real container runtime smoke is still required.

## Model access

Use Vercel's built-in Gateway identity or BYOK with your own [AI Gateway API key](https://vercel.com/ai-gateway). Local hosting needs a Gateway key (or advanced existing official configuration). BYOK for a new Vercel installation is entered at a masked prompt and sent to the provider environment through the existing installer, not stored in the setup state. If interrupted before the keys step completes, the wizard asks again; for already-deployed projects use the Vercel project environment settings and redeploy. This is not support for importing consumer subscription sessions, arbitrary model endpoints, or local inference.

## Computer

- **InstaBox:** install the official InstaBox CLI from [its documentation](https://instabox.sh/docs/reference/cli). The wizard checks login and prompts for the official device-code sign-in if needed. Choose your existing dedicated Linux VM or NEW to create one, only after reviewing charges and confirming. A new machine is created without vault/org secret delivery and retains idle suspension. Select the intended account and machine. The wizard calls the existing bounded worker installer; no SSH credentials or inbound port required. If creation fails ambiguously, check the machine list before trying again.
- **Local compute:** skip InstaBox completely. Use an existing Linux machine (Windows: WSL Linux). In the local control-plane case, start another terminal and run `python setup.py --worker-only`; for cloud hosting, choose the deployed HTTPS origin. The same bounded outbound worker runs with private device credentials and a separate allowed workspace. Only loopback HTTP is supported for the local control plane. For remote Linux, use a deployed HTTPS control plane.

Sign into ZipBot, open Computer and create a one-use enrollment code. Enter it only at the masked local prompt. Confirm heartbeat and a harmless exact-approved file operation. On a later run select resume, not enroll; if the device expired, use owner-authorized re-enrollment and choose replace. A failed or unverified deployment is not success. No unattended cloud compute or paid wake is enabled by default.

The existing [deployment release gates](DEPLOYMENT.md) still apply. The current worker supports bounded file operations only; browser and external application actions are not ready for customer use. The new wizard has mocked-provider tests, not a live cloud provisioning test.

```sh
python -B -m unittest discover -s tools/instabox -v
```

Fresh installs default to GPT-5 mini, which is eligible for Vercel AI Gateway free monthly credit as of December 24, 2026. You can choose another model explicitly; check the current model catalog and costs. Existing installs retain their selected model.
