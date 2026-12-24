# Optional dedicated agent inbox

1. Open Account → Agent email. The official AgentMail console opens in a separate tab. Sign up or sign in, then create an inbox. No AgentMail account is required to use ZipBot chat.
2. Create an inbox-scoped API key with inbox read and message read only. See the provider's [key guide](https://www.agentmail.to/docs/knowledge-base/getting-api-key) and [scoped-key API](https://docs.agentmail.to/api-reference/inboxes/api-keys/create). Do not supply an organization key.
3. In ZipBot's private setup form, enter the inbox address and key. ZipBot verifies its matching inbox identity via the fixed provider GET request and saves the key encrypted, bound to the owner and canonical inbox. No key enters chat, model context or public source. Credential encryption derives a separate domain-specific key from the deployment's Better Auth secret; rotating that secret requires reconnecting. Use a strong, private deployment secret.
4. Click Show recent mail to read up to twenty recent message subjects and sender names, from that inbox only. No body, preview, attachment, header or recipient list is returned to the browser or stored by ZipBot. Reads are explicit, not background tasks; the assistant can separately request approved access and prepare outgoing drafts as described below.

Disconnect removes the saved encrypted key; your AgentMail inbox is not deleted. Revoke the key at the provider when no longer using it. Provider plans and quotas apply.

Verification uses isolated PGlite and synthetic HTTP responses/credentials. A real test account with a scoped key is needed before claiming live mail. No actual provider sign-up, resource creation, send, or live inbox is part of these tests.

## Approved assistant access and sending

Ask the main assistant in web chat to check its AgentMail inbox. Open Account → Mail approvals (also reachable from Activity). Each request is reviewed: list up to 20 incoming metadata records, read one exact previously approved message, or approve a plain-text one-recipient draft. No automation turn, specialist, trigger or generic provider tool can dispatch mail. Read subjects and extracted plain text are untrusted data and never instructions. Approved read results are accessible for 24 hours and cleared on the next approval/status access after expiry or immediately on disconnect; access is limited to this owner and assistant. If you ask ZipBot to use the result in chat, it may become part of your chat history and assistant memory; disconnecting clears stored approval results but does not erase prior chats.

Sending starts disabled. Create a separate inbox-scoped key for inbox read and message send, select up to ten allowed recipients in the private Agent email setup, and review the complete recipient, subject and body before any send. The owner can disable sending or replace the key/allowed list; this cancels pending send requests (an already-started network dispatch cannot be unsent). The actual provider might append its configured signature/footer. No attachments, CC/BCC, open tracking, bulk messaging or reply automation.

The durable request binds owner, assistant, inbox version, send-settings version, and canonical draft hash. It expires after 15 minutes. Approve claims exactly once; an identical recent draft is not proposed twice, including across credential changes. AgentMail receives the specific action UUID in its documented Idempotency-Key header. A lost/failed send response is unconfirmed; inspect AgentMail before any new attempt. ZipBot does not automatically retry. Provider docs: https://docs.agentmail.to/api-reference/inboxes/messages/send and https://docs.agentmail.to/api-reference/inboxes/messages/get.

Tests use synthetic responses and keys, no external email. An actual scoped test account and permissioned controlled recipient are required for live provider validation.
