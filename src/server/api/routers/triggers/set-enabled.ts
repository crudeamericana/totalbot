import {
  setTriggerEnabledInput,
  setTriggerEnabledOutput,
} from "./set-enabled.schema";
import { protectedProcedure } from "~/server/api/trpc";
import { toTriggerRow } from "~/server/triggers/_utils/to-trigger-row";
import { setTriggerEnabled } from "~/server/triggers/set-trigger-enabled";

/** Switches a trigger on or off in Composio, then in its row. */
export const setEnabled = protectedProcedure
  .input(setTriggerEnabledInput)
  .output(setTriggerEnabledOutput)
  .mutation(async ({ ctx, input }) =>
    toTriggerRow(
      await setTriggerEnabled(ctx.db, {
        subscriptionId: input.id,
        ownerId: ctx.session.user.id,
        enabled: input.enabled,
      }),
    ),
  );
