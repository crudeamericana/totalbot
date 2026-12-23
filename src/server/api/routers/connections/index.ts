import { addCustomMcp } from "~/server/api/routers/connections/add-custom-mcp";
import { connect } from "~/server/api/routers/connections/connect";
import { disconnect } from "~/server/api/routers/connections/disconnect";
import { finishConnect } from "~/server/api/routers/connections/finish-connect";
import { listAccounts } from "~/server/api/routers/connections/list-accounts";
import { listToolkits } from "~/server/api/routers/connections/list-toolkits";
import { removeCustomMcp } from "~/server/api/routers/connections/remove-custom-mcp";
import { rename } from "~/server/api/routers/connections/rename";
import { createTRPCRouter } from "~/server/api/trpc";

export const connectionsRouter = createTRPCRouter({
  addCustomMcp,
  connect,
  disconnect,
  finishConnect,
  listAccounts,
  listToolkits,
  removeCustomMcp,
  rename,
});
