# Optional dedicated agent inbox

1. Open Account → Agent email. The official AgentMail console opens in a separate tab. Sign up or sign in, then create an inbox. No AgentMail account is required to use ZipBot chat.
2. Create an inbox-scoped API key with inbox read and message read only. See the provider's [key guide](https://www.agentmail.to/docs/knowledge-base/getting-api-key) and [scoped-key API](https://docs.agentmail.to/api-reference/inboxes/api-keys/create). Do not supply an organization key.
3. In ZipBot's private setup form, enter the inbox address and key. ZipBot verifies its matching inbox identity via the fixed provider GET request and saves the key encrypted, bound to the owner and canonical inbox. No key enters chat, model context or public source. Credential encryption derives a separate domain-specific key from the deployment's Better Auth secret; rotating that secret requires reconnecting. Use a strong, private deployment secret.
4. Click Show recent mail to read up to twenty recent message subjects and sender names, from that inbox only. No body, preview, attachment, header or recipient list is returned to the browser or stored by ZipBot. Reads are explicit, not background tasks; the assistant cannot read or send mail itself in this milestone.

Disconnect removes the saved encrypted key; your AgentMail inbox is not deleted. Revoke the key at the provider when no longer using it. Provider plans and quotas apply.

Verification uses isolated PGlite and synthetic HTTP responses/credentials. A real test account with a scoped key is needed before claiming live mail. No actual provider sign-up, resource creation, send, or live inbox is part of these tests.
