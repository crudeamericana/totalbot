# Daily model-call limits

Account → Usage limits shows how many model calls ZipBot has reserved today and how many remain. The default is 100, configurable by the signed-in owner from 1–1,000. The counter resets at midnight UTC. A task may require more than one model call. Chat, routine/trigger turns, subsequent tool-loop steps and specialist second opinions use the same durable daily admission counter. The existing hourly rate limit also applies; model retries are disabled.

A transaction locks the owner before checking and incrementing the counter, so concurrent assistants cannot reserve beyond the cap. If the database cannot confirm a reservation, that model call does not start. Failed or aborted calls still count once reserved. Changing a limit cannot undo already admitted work. This is a call-count budget, not actual token counts, dollar cost, or provider billing and cannot guarantee free usage.

Existing separate limits remain: bounded computer job queue/worker lease, app-approval expiry and daily request limits, specialist per-turn/owner limits, and read-only AgentMail setup/refresh limits. The project does not automatically add credits or change provider plans.
