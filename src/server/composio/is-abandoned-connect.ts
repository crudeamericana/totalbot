import "server-only";
import type { ComposioAccount } from "~/server/composio/describe-accounts";

export const abandonedConnectAfterMs = 10 * 60 * 1000;

// Composio's own wording for a connect that expired before the person finished signing in.
const expiredConnectReasonPrefix =
  "authorization was started but not completed";

/** A connect the person never finished: still pending after 10 minutes, or already expired for that reason. */
export const isAbandonedConnect = (
  account: Pick<ComposioAccount, "status" | "statusReason" | "createdAt">,
  now: Date,
): boolean => {
  if (account.status === "INITIATED" || account.status === "INITIALIZING") {
    return (
      now.getTime() - Date.parse(account.createdAt) > abandonedConnectAfterMs
    );
  }
  return (
    account.status === "EXPIRED" &&
    (account.statusReason ?? "")
      .toLowerCase()
      .startsWith(expiredConnectReasonPrefix)
  );
};
