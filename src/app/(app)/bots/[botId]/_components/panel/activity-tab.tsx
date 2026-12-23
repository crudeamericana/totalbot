"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence } from "motion/react";

import { ActivityTabSkeleton } from "~/app/(app)/bots/[botId]/_components/panel/activity-tab.skeleton";
import { RoutineRow } from "~/app/(app)/bots/[botId]/_components/panel/routine-row";
import { RunRow } from "~/app/(app)/bots/[botId]/_components/panel/run-row";
import { TriggerRow } from "~/app/(app)/bots/[botId]/_components/panel/trigger-row";
import { Alert } from "~/design-system/components/alert";
import { Button } from "~/design-system/components/button";
import { ItemList } from "~/design-system/components/item-list";
import { SectionHeader } from "~/design-system/components/section-header";
import { useTRPC } from "~/trpc/react";

const runningRefetchMs = 5000;

/** What the bot does on its own: its routines and triggers, each switchable and deletable, and their recent runs. */
export function ActivityTab({ botId }: { botId: string }) {
  const trpc = useTRPC();
  const routines = useQuery(trpc.routines.list.queryOptions({ botId }));
  const triggers = useQuery(trpc.triggers.list.queryOptions({ botId }));
  const runs = useQuery(
    trpc.runs.list.queryOptions(
      { botId },
      {
        refetchInterval: (query) =>
          query.state.data?.some((run) => run.status === "running")
            ? runningRefetchMs
            : false,
      },
    ),
  );

  if (routines.isError || triggers.isError || runs.isError) {
    const error = routines.error ?? triggers.error ?? runs.error;
    return (
      <Alert
        tone="critical"
        actions={
          <Button
            size="sm"
            onClick={() => {
              void routines.refetch();
              void triggers.refetch();
              void runs.refetch();
            }}
          >
            Try again
          </Button>
        }
      >
        {error?.data?.userMessage ?? "Couldn't load activity."}
      </Alert>
    );
  }
  if (routines.isPending || triggers.isPending) return <ActivityTabSkeleton />;
  // Times are counted from the fetch, so the server and the browser render the same words.
  const fetchedAt = new Date(runs.dataUpdatedAt);
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="activity-routines"
        className="flex flex-col gap-2"
      >
        <SectionHeader size="sm" title="Routines" titleId="activity-routines" />
        {routines.data.length === 0 ? (
          <p className="text-label text-ink-secondary">No routines</p>
        ) : (
          <ItemList columns={1}>
            <AnimatePresence initial={false} mode="popLayout">
              {routines.data.map((routine) => (
                <RoutineRow key={routine.id} routine={routine} />
              ))}
            </AnimatePresence>
          </ItemList>
        )}
      </section>
      <section
        aria-labelledby="activity-triggers"
        className="flex flex-col gap-2"
      >
        <SectionHeader size="sm" title="Triggers" titleId="activity-triggers" />
        {triggers.data.length === 0 ? (
          <p className="text-label text-ink-secondary">No triggers</p>
        ) : (
          <ItemList columns={1}>
            <AnimatePresence initial={false} mode="popLayout">
              {triggers.data.map((trigger) => (
                <TriggerRow key={trigger.id} trigger={trigger} />
              ))}
            </AnimatePresence>
          </ItemList>
        )}
      </section>
      {runs.data && runs.data.length > 0 ? (
        <section
          aria-labelledby="activity-runs"
          className="flex flex-col gap-2"
        >
          <SectionHeader
            size="sm"
            title="Recent runs"
            titleId="activity-runs"
          />
          <ItemList columns={1}>
            <AnimatePresence initial={false} mode="popLayout">
              {runs.data.map((run) => (
                <RunRow key={run.id} run={run} now={fetchedAt} />
              ))}
            </AnimatePresence>
          </ItemList>
        </section>
      ) : null}
    </div>
  );
}
