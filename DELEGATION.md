# Optional specialist second opinions

You have one main ZipBot. Create an extra assistant only if you want a separate expertise or role, then ask ZipBot for its second opinion. Your main assistant sends a short brief and gets a text result. Account → Delegated work shows the exact brief, specialist name, outcome and result.

This is not an autonomous team or a second full chat session. The specialist uses its own SOUL.md role configuration (up to 4,000 characters), only the supplied brief, and the configured model. It cannot read any chat history, use apps, change files, send messages or delegate again. One specialist call per chat turn, two in progress per owner, 20 per owner per rolling day, a 30-second model timeout and 1,000 output-token limit. The shared model quota also applies. Standard inference costs may apply. There are no background retries.

Tests exercise the real isolated database migration, owner isolation, same-turn idempotency, concurrent claims, failed execution, brief validation and the actual model-call boundary (synthetic model). This preserves the primary assistant as the point of contact.
