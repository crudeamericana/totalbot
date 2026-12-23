"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion as animated } from "motion/react";
import { useState } from "react";
import type { z } from "zod";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { routineDescription } from "~/app/(app)/bots/[botId]/_components/panel/_utils/routine-description";
import { IconButton } from "~/design-system/components/button";
import { ConfirmDialog } from "~/design-system/components/confirm-dialog";
import { Item, ItemActions } from "~/design-system/components/item-list";
import { Switch } from "~/design-system/components/switch";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconTrash } from "~/design-system/icons";
import { toast } from "~/design-system/lib/toast";
import type { routineRow } from "~/server/api/routers/routines/list.schema";
import { motion } from "~/styles/motion";
import { useTRPC } from "~/trpc/react";

const AnimatedItem = animated.create(Item);

/** One routine: its schedule and channels, a switch that turns it on or off at once, and delete behind a confirm. */
export function RoutineRow({
  routine,
}: {
  routine: z.infer<typeof routineRow>;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const [confirming, setConfirming] = useState(false);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries(trpc.routines.list.queryFilter()),
      queryClient.invalidateQueries(trpc.runs.list.queryFilter()),
    ]);
  const setEnabled = useMutation(
    trpc.routines.setEnabled.mutationOptions({
      onSettled: refresh,
      onError: showFailure,
    }),
  );
  const remove = useMutation(
    trpc.routines.remove.mutationOptions({
      onSuccess: async () => {
        toast.success(`${routine.name} deleted.`);
        await refresh();
      },
      onError: showFailure,
    }),
  );
  // Shows the flip at once; the list's refetch settles it either way.
  const enabled = setEnabled.isPending
    ? setEnabled.variables.enabled
    : routine.enabled;

  return (
    <AnimatedItem
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: motion.base, ease: motion.ease }}
      title={routine.name}
      description={routineDescription(routine)}
    >
      <ItemActions>
        <Switch
          aria-label={routine.name}
          checked={enabled}
          onCheckedChange={(next) =>
            setEnabled.mutate({ id: routine.id, enabled: next })
          }
        />
        <Tooltip content="Delete routine">
          <IconButton
            size="sm"
            aria-label={`Delete ${routine.name}`}
            onClick={() => setConfirming(true)}
          >
            <IconTrash />
          </IconButton>
        </Tooltip>
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={`Delete ${routine.name}?`}
          description="The routine and its runs are deleted. This can't be undone."
          confirmLabel="Delete"
          tone="critical"
          onConfirm={() => remove.mutateAsync({ id: routine.id })}
        />
      </ItemActions>
    </AnimatedItem>
  );
}
