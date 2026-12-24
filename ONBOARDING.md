# Start here

**Already have a running ZipBot website?** Sign in. On a new installation choose **Quick Start**, then connect OpenRouter and choose **Do it later**. A previously connected installation can go straight to chat. No computer or email setup is required. Connect optional tools through **Account → Get started**.

**Installing ZipBot yourself?** Use the guided wizard below. It is a developer setup today; a downloadable one-click desktop installer will come later.

Download/clone ZipBot, install Python 3.10+, Node 26.15+, pnpm 12.29, and run from its folder:

```sh
python setup.py
```

On Windows prefer WSL Linux for the local worker. The wizard is interactive and re-runnable; `python setup.py --dry-run` performs no calls or writes.

## Control plane

- **Vercel (default):** install Git and [GitHub CLI](https://cli.github.com/). The bundled ZipBot installer (derived from Botstack) signs into GitHub and Vercel using their official interactive authentication, creates your own private repository and Vercel project, and connects Postgres and Redis. You do **not** need a pre-created Vercel project. Choose a fresh project name; do not reuse a production/customer database. Free setup selects an explicitly reported Vercel Hobby team (personal, non-commercial use) and asks the Marketplace for an available Free plan with no required payment method, zero quoted costs, and no prepayment. It never selects an existing paid integration plan, switches an integration plan, or opens paid checkout when free allocation is exhausted. If Vercel cannot verify a free plan, choose Local or enter existing dedicated storage URLs after independently confirming their pricing. Composio and external message channels are skipped on a new Quick Start installation. The wizard invokes the imported ZipBot source template, not the stock Botstack repository. On rerun it uses the installer state in the destination folder (default sibling `totalbot-install`, override with `--dir PATH`), and will stop on incompatible ownership rather than take over an unrelated project.
- **Local (development):** no Vercel or InstaBox login required. Choose **docker** (recommended if Docker with Compose is installed and running) and the wizard generates private credentials, starts its own loopback-only pgvector/Postgres and Redis stores, and waits for health. Or choose **existing** to supply your own dedicated running Postgres/Redis. Either option supports local AI without an account/card on compatible hardware, the optional OpenRouter sign-in without a card, or BYOK separately. Composio is optional; press Enter to skip it. Local development starts with web chat only. With confirmation the wizard installs locked dependencies, generates Prisma, migrates the dedicated database, and starts Next bound to loopback. It creates a private ignored .env if absent, never overwrites it. Port 3000 must be free; the wizard refuses to silently switch to another port. Consolidate any Next.js development/production dotenv overrides in the private .env first. Existing private .env is reused; verify it before migration. On Linux, restrict a preexisting .env with chmod 600 .env. Use `python setup.py --stop-local` to stop only this installation’s Docker stores without deleting volumes or credentials. The wizard never adopts a remote Docker daemon, never replaces an existing .env, and refuses mismatched storage configuration. To prevent accidental migration of another database, the wizard uses reviewed values from its private .env rather than ambient database variables, and stops if an unreviewed .env.local override exists. Docker prerequisites: [official install guide](https://docs.docker.com/get-docker/). Database and Redis ports bind 127.0.0.1 using random credentials; a local Docker daemon administrator can inspect its container configuration. Vercel-specific queues/channels are not certified locally. The Docker path has mocked orchestration checks; a real container runtime smoke is still required. Native PostgreSQL/pgvector and Redis existing-stores setup, the initial database migrations, private registration and assistant creation were exercised in an isolated Linux environment.

## Model access

Quick Start uses the cardless OpenRouter free plan. You can also choose Vercel’s existing Gateway identity or BYOK with your own [AI Gateway API key](https://vercel.com/ai-gateway); these are optional, separate from the free allowance, and provider charges may apply. Local hosting can use an on-device model or OpenRouter. No Gateway key is required for Quick Start or on-device inference. BYOK for a new Vercel installation is entered at a masked prompt and sent to the provider environment through the existing installer, not stored in the setup state. If interrupted before the keys step completes, the wizard asks again; for already-deployed projects use the Vercel project environment settings and redeploy. BYOK does not import consumer subscription sessions or arbitrary model endpoints; the separate on-device path handles local inference.

## Computer (optional)

The installer defaults to **skip** once the control plane is ready. Start chatting first; connect a computer later only if you need one. InstaBox now [requires card verification](https://instabox.sh/changelog) for new Free accounts before their first sandbox/CI run (announced Dec 23, 2026); its GPU machines are paid-only. Neither is required for ZipBot Quick Start or your own local model.


- **InstaBox:** install the official InstaBox CLI from [its documentation](https://instabox.sh/docs/reference/cli). The wizard checks login and prompts for the official device-code sign-in if needed. Choose your existing dedicated Linux VM or NEW to create one, only after reviewing charges and confirming. A new machine is created without vault/org secret delivery and retains idle suspension. Select the intended account and machine. The wizard calls the existing bounded worker installer; no SSH credentials or inbound port required. If creation fails ambiguously, check the machine list before trying again.
- **Local compute:** skip InstaBox completely. Use an existing Linux machine (Windows: WSL Linux). In the local control-plane case, start another terminal and run `python setup.py --worker-only`; for cloud hosting, choose the deployed HTTPS origin. The same bounded outbound worker runs with private device credentials and a separate allowed workspace. Only loopback HTTP is supported for the local control plane. For remote Linux, use a deployed HTTPS control plane.

Sign into ZipBot, open Computer and create a one-use enrollment code. Enter it only at the masked local prompt. Confirm heartbeat and a harmless exact-approved file operation. On a later run select resume, not enroll; if the device expired, use owner-authorized re-enrollment and choose replace. A failed or unverified deployment is not success. No unattended cloud compute or paid wake is enabled by default.

The existing [deployment release gates](DEPLOYMENT.md) still apply. The current worker supports bounded file operations only; browser and external application actions are not ready for customer use. The new wizard has mocked-provider tests, not a live cloud provisioning test.

```sh
python -B -m unittest discover -s tools/instabox -v
```

Fresh installations default to the OpenRouter free router; existing Gateway installations retain their chosen model. Gateway is not the cardless route.

### Private first-account setup

On a new install the wizard generates a private setup code, saves it in a
user-only local file, and displays it in your interactive terminal when setup
finishes. On the ZipBot sign-in page, choose **Create account** and enter this
code along with your email and password. Later sign-ins use just your email
and password. Do not share the code or put it in a URL, email, Git, or logs.

New account registration is closed when the server has no `ZIPBOT_SIGNUP_CODE`.
This protects your model allowance even when the self-hosted site is public.
Your existing accounts are unaffected. For an existing installation without a
code, or if you lost/rotated it, generate a new random 32-byte URL-safe string,
set the server-only `ZIPBOT_SIGNUP_CODE` in the private local .env or as a
sensitive Vercel environment variable, and restart/redeploy. Existing sessions
remain valid. If you previously changed the hosted code manually, the old
local saved code may no longer match; use your current code. Do not alter
BETTER_AUTH_SECRET to recover a setup code.

### Zip Usage

ZipBot's default hosted mode displays one daily safety allowance. A reserved
model step, approved email/app operation, admitted computer job or explicit
machine wake each uses one step. The default free-router cap is at most 50 steps per UTC day (up to 150 only for an eligible optional developer/business Groq connection);
no automatic plan upgrade or paid checkout. Already admitted jobs can finish,
and status, cancellation and owner controls remain available. Actual provider
free credits/limits and costs are independent and are not inferred from this bar.
Local/BYOK users see their own safety allowance and may adjust it; local compute
does not automatically provide local model inference.

### Start with free AI (no payment card required for inference)

Choose **free** (the default) in `python setup.py`. The wizard prepares the
installation; the provider's official account sign-in is still required.
After creating your ZipBot account, click **Connect free AI**, authorize
OpenRouter, then optionally connect additional AI providers or choose Do it later to proceed to ZipBot. No API key copying and no payment card
for the OpenRouter free plan. Separate Vercel/Neon/Redis sign-ins and quotas
still apply for hosted setup; local mode is also available.

ZipBot uses only the documented `openrouter/free` model, requests $0 pricing
and excludes providers that collect data. No paid fallback, paid tool plugin,
or automatic subscription. A provider can reject requests if no eligible model
is available. The free plan documents 50 requests/day; actual account limits,
availability and other usage may be more restrictive. Zip Usage caps free
admissions at 50 work steps/day, including approved app/email/computer work.
The encrypted per-owner credential is exchanged using one-time, session-bound
PKCE, not kept in browser storage or logs. Disconnect removes ZipBot's local
credential; revoke the issued key in OpenRouter settings for complete revocation.
Existing Gateway users may retain their existing model or explicitly switch.
Free inference is not guaranteed unlimited, and customer data requests are
processed by the chosen model provider under its privacy terms.

References: https://openrouter.ai/pricing,
https://openrouter.ai/docs/guides/overview/auth/oauth,
https://openrouter.ai/docs/cookbook/get-started/free-models-router-playground,
https://openrouter.ai/docs/guides/routing/provider-selection

### Quick Start, BYOK, Local

After private account creation, choose Quick Start (recommended), BYOK, or
Local. Quick Start authorizes the free model router, then opens an optional
capacity screen: eligible developer/business Groq accounts can be connected with one account-owned key (validated
using its read-only model list, no inference at connection time). Choose
**Do it later** to start immediately. Cloudflare is listed as unavailable
until we can validate its free plan safely.

Groq's [Services Agreement](https://console.groq.com/docs/legal/services-agreement) excludes direct consumer use. Eligible developers/businesses explicitly confirm this use and that their account is on the non-billing Free plan, and accept its data handling; the public API cannot attest the billing tier.
Reconfirm every 30 days and disconnect before upgrading. ZipBot caps Groq
at 100 model requests per owner per UTC day, pins GPT-OSS 20B on-demand,
and permits only local function tools. No paid or provider-hosted tools,
auto-upgrade, duplicate accounts, or automatic replay. The router selects
one eligible model for each turn: OpenRouter first, Groq when OpenRouter's
app allowance or provider cooldown blocks it. A partial or ambiguous turn
is never replayed on a different provider. A 429 pauses that provider until
its retry cooldown; 402 pauses through the day. A new task can use another
authorized provider. Zip Usage reflects app-admitted work, with measured
per-provider counters in details, not actual vendor balances.

BYOK accepts an explicitly supplied, encrypted owner Vercel AI Gateway key
and uses the default GPT-5 mini model, subject to that user's provider
charges. Local means local ZipBot hosting, with the option to use an on-device model. The installer can use local Postgres and Redis with its private Docker stack. On-device mode requires loopback-only storage and does not silently fall back to cloud AI.

Provider eligibility is checked before adding an adapter. On Dec 24, 2026,
the documented Pollinations catalog query
`/text/models?free=true&source=official&capabilities=tool_calling&agent=false`
returned no models. The only official zero-price text entry lacked tools,
and the only tool-capable zero-price entry was community-hosted. ZipBot does
not connect a personal assistant's data to that unverified endpoint.
Pollinations is marked unavailable until a suitable official model and a
verifiably Quest-only credential exist. No card/signup request is shown.

### No card at the front gate

ZipBot does not collect card details, initiate automatic top-ups or open paid
checkout in its default installer. Supported no-card plans are not unlimited:

- [Vercel Hobby](https://vercel.com/docs/plans/hobby) is personal and non-commercial; select Local if you don't want cloud infrastructure accounts. Commercial hosting may require a different plan.
- [Neon Free](https://neon.com/pricing) and [Upstash Redis Free](https://upstash.com/docs/redis/overall/billing) do not require cards. In hosted setup ZipBot checks the actual Marketplace plan returned by [Vercel's billing-plan API](https://vercel.com/docs/rest-api/integrations/list-integration-billing-plans) before creating stores. A free plan unavailable or ambiguous means stop, not upgrade.
- On resume, an existing store can have changed outside ZipBot. Confirm its current no-billing Free plan before reusing it. Provider pricing, free allowances, and upgrades made outside ZipBot are independent; Upstash warns adding a first payment method can convert existing free resources to paid. Keep billing disabled if you want to stay free.
- Existing dedicated database URLs are owner-managed. Their billing is not independently attested. Local storage is the cloud-free alternative.
- Advanced hosted plans are explicitly opt-in: `python setup.py --allow-paid-infra`. The terminal asks for confirmation; this does not add payment details itself.
- OpenRouter is first; optional eligible developer/business Groq requires explicit consent and is hidden behind the relevant connection choice. Older pricing-only Groq confirmations are suspended until reconfirmed. No actual capacity is advertised for ineligible or disconnected accounts.

Additional provider evaluation: Cloudflare Workers AI Free stops at its daily
allocation, but a supported API did not establish the account's current
Workers Free plan reliably. Puter's free monthly allowance is unspecified and
an app's authorization includes more than inference; no secure, inference-only
server credential or enforceable no-billing allowance was established. Kado
managed inference may retain prompts and inject sponsored context and its
docs exclude unattended batch/enterprise workloads; it is not appropriate
for ZipBot's personal-agent default. Pollinations currently has no official
free tool-capable model. None is enabled and no owner account signup is
requested for them. Revisit if provider terms, billing and security permit.

## Connect your apps (optional)

From Account → Connections, open the official Composio sign-in/create-account
link if your deployment is not configured. The installation owner adds the
private Composio key to the deployment environment (or local .env) and
restarts; do not paste keys into chat. This is not a requirement for Quick Start.
Review the provider's account consent independently. In Connections, choose
Connect Gmail or Connect Google Calendar and finish the provider sign-in.
Ask ZipBot to view Gmail labels or the next seven days of your main calendar,
then open App approvals and inspect the exact read operation before approving.
Google Calendar reads only one page of up to 20 event titles/start/end times,
including overlapping ongoing events, within the displayed UTC window. It does
not request attendee emails, locations, descriptions, invitations or changes.
No automatic replay or arbitrary connected-app execution. Other catalog apps
are marked unsupported for agent execution; existing account management remains.
The executor and result privacy have synthetic tests, not real Google consent
or live account read approval yet. Provider limits and OAuth scopes remain separate.

## On-device model Quick Start

1. Download ZipBot and install its local prerequisites (Python, Node, pnpm,
   and Docker with Compose or your own local Postgres and Redis).
2. Run `python setup.py --scan-local-models` to see actual OS/CPU, total and
   available RAM, disk and detected VRAM where supported. This does not
   install, download, or contact a model provider. On Apple Silicon the
   GPU uses unified memory; unknown VRAM on other machines is not guessed.
3. Install [Ollama](https://ollama.com/download) from its official page (stable
   0.40+). This is a one-time user action, not a card or account signup.
4. Run `python setup.py --local-models`. The wizard sets up local storage,
   recommends a conservatively fitting, responsive reviewed model, and asks
   before a download. The official Ollama CLI shows download progress;
   Ctrl-C cancels and a later run can reuse the downloaded cache. No arbitrary
   model URL is accepted. The wizard checks the exact reviewed manifest and
   download size before pulling, and checks installed digest and tool
   support afterward. A changed manifest fails closed, not silently replaced.
5. Keep that terminal open, visit http://localhost:3000 and create your
   private account. The selected model is the only inference path. To change
   models, stop the terminal and rerun `python setup.py --local-models`.
   Explicitly choose `python setup.py --free-models` for a local app with
   cloud OpenRouter inference instead; there is never automatic fallback.

Reviewed quantized models from the official Ollama catalog (manifest bytes
verified Dec 24, 2026): [Qwen3 4B](https://ollama.com/library/qwen3:4b-q4_K_M),
2.6 GB; [Qwen3.5 4B](https://ollama.com/library/qwen3.5:4b-q4_K_M), 3.3 GB;
[Qwen3.5 9B](https://ollama.com/library/qwen3.5:9b-q4_K_M), 6.6 GB; and [GPT-OSS 20B](https://ollama.com/library/gpt-oss:20b), 13.8 GB. All publish
tool support and Apache-2.0 licensing. The estimates are conservative at a
fixed 8K context, 1 parallel inference and bounded 1,536-token output; smaller
models may be less capable or slow on CPU. Disk download size is not RAM or
VRAM, and larger contexts need more memory. The installer declines unknown
or insufficient RAM/disk rather than guessing a fit. Actual performance
depends on runtime, OS, and GPU drivers.

A dedicated Ollama child process uses fixed loopback port 11435, private
ignored `.zipbot-models/` storage and `OLLAMA_NO_CLOUD=1`; it is stopped
when the setup terminal exits. ZipBot does not reuse a running third-party
local server, open external inference hosts, accept arbitrary URLs, or
automatically select an alternative provider. Keep the local ports private.
Other local processes on the same device can access loopback services, so
the host OS remains a trust boundary. User-approved optional external actions
and independently configured apps retain their own privacy boundaries.

The hosted website lists model choices but cannot reliably inspect your
actual hardware or download to your machine; run the provided installer on
the intended computer. Model protocol, tool-loop, streaming and download orchestration have fixture tests. On a real disposable CPU-only Linux machine, Qwen3 4B was downloaded, verified and exercised through ZipBot's actual streaming model adapter, including a synthetic tool call and final answer. The lightest Qwen3 starter intentionally uses no-thinking mode for responsiveness on CPU. The same model subsequently passed actual local HTTP onboarding, streamed chat/reload and a real read-only routine tool using native PostgreSQL and Redis. For the lightest starter, ZipBot initially loads only relevant tool schemas, with on-demand capability discovery; unavailable apps do not inflate the prompt. CPU-only use is still slower than GPU inference. The other three models, Docker setup, and macOS/Windows installation remain release gates.

### Writing quality

ZipBot's system instructions favor direct, factual drafts and preservation
of meaningful details on revision. For substantial user-requested prose,
the optional local `review_draft` tool offers bounded style advice and
checks observable missing anchors (numbers/units, URLs, inline code,
negation). It does not rewrite text, require an extra inference service,
score authorship, or guarantee factual correctness. It is not a gate for
ordinary chats. The approach is inspired by [ai-slop-lint](https://github.com/0xBreadguy/ai-slop-lint)
(MIT / Apache-2.0); ZipBot uses its own small implementation and does not
download or execute that project's binary or third-party rulepacks.
