import type { AccountStatus } from "~/server/api/routers/connections/list-accounts.schema";
import { brokenText, connectingText } from "~/app/_utils/account-status-text";
import { formatCount } from "~/design-system/lib/format";

/**
 * An app's one line in the Apps tab: a broken account first, since it needs the person, then the
 * only account's label, then how many there are.
 */
export const appStatus = (
  accounts: { label: string; status: AccountStatus }[],
) => {
  if (accounts.some(({ status }) => status === "broken")) {
    return { text: brokenText, critical: true };
  }
  const [only] = accounts;
  if (accounts.length === 1 && only !== undefined) {
    return {
      text: only.status === "connecting" ? connectingText : only.label,
      critical: false,
    };
  }
  return { text: formatCount(accounts.length, "account"), critical: false };
};
