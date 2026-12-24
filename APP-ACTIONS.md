# App approvals (development milestone)

In your web chat, ask ZipBot to show your Gmail label names. Connect Gmail in Apps if it is not connected; when more than one Gmail account is available, choose one. Open Account → App approvals and confirm the account and the read-only request. Approve once or reject. Results are available there and the assistant can check the request in chat.

Only Gmail labels are supported. No messages, sending, changing records, generic tool execution, arbitrary URLs, or unattended app execution. A recorded request binds the exact owner, assistant, connected account, operation and field mask; an approval expires after 15 minutes, only the authenticated same-origin owner may approve, and execution claims once before a provider call. The locked Composio SDK disables execution retries in its proxy transport. The account must still be active and owned immediately before the read. The result contains only bounded label ID/name/type metadata. Labels are untrusted data, not instructions. If a response is lost or rejected, the request fails rather than replaying.

Local verification uses a disposable PGlite database with committed migrations and synthetic provider fixtures; no real inbox is touched. Production provider validation still needs a deliberately connected test Gmail account and a project key with the necessary narrowly scoped permissions. No provider permission is granted by the application just because a connection exists.

Official APIs: https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.labels/list and https://docs.composio.dev/reference/sdk-reference/typescript/tools
