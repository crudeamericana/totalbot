import {
  finishConnectInput,
  type FinishConnectInput,
} from "~/server/api/routers/connections/finish-connect.schema";

type ConnectReturnParams = Pick<URLSearchParams, "get">;

export type ConnectReturn =
  | { kind: "none" }
  | { kind: "unnamed" }
  | { kind: "unreadable" }
  | { kind: "failed"; toolkit: string }
  | { kind: "success"; toolkit: string; input: FinishConnectInput };

/**
 * What Composio's return says: `connected=<toolkit>` from our callback, `status` and
 * `connected_account_id` from Composio, and `replace` after a Reconnect. A custom server's
 * callback names no toolkit, so Composio's parameters alone are an unnamed return.
 */
export const readConnectReturn = (
  params: ConnectReturnParams,
): ConnectReturn => {
  const toolkit = params.get("connected");
  if (toolkit === null) {
    const fromComposio =
      params.get("status") !== null ||
      params.get("connected_account_id") !== null;
    return { kind: fromComposio ? "unnamed" : "none" };
  }
  const parsed = finishConnectInput.safeParse({
    status: params.get("status") ?? undefined,
    newAccountId: params.get("connected_account_id") ?? undefined,
    replaceAccountId: params.get("replace") ?? undefined,
  });
  if (!parsed.success) return { kind: "unreadable" };
  if (parsed.data.status === "failed") return { kind: "failed", toolkit };
  return { kind: "success", toolkit, input: parsed.data };
};
