"use client";

import { motion as animated } from "motion/react";
import Link from "next/link";
import type { z } from "zod";

import { runDuration } from "~/app/(app)/bots/[botId]/_components/panel/_utils/run-duration";
import { Item, ItemCell } from "~/design-system/components/item-list";
import { Spinner } from "~/design-system/components/spinner";
import { formatAgo } from "~/design-system/lib/format";
import type { listRunsOutput } from "~/server/api/routers/runs/list.schema";
import { motion } from "~/styles/motion";

const AnimatedItem = animated.create(Item);
const settingsSuffix = " in Settings.";

/** One routine or trigger run: its name, when it started, how long it took if it succeeded, and on failure what went wrong. */
export function RunRow({
  run,
  now,
}: {
  run: z.infer<typeof listRunsOutput>[number];
  now: Date;
}) {
  const error = run.error ?? "";
  // Only a trailing "in Settings." is the fix to link; other mentions stay text.
  const linksSettings = error.endsWith(settingsSuffix);
  const duration = runDuration(run);
  return (
    <AnimatedItem
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: motion.base, ease: motion.ease }}
      title={run.sourceName}
      description={
        run.status === "failed" ? (
          <span className="text-critical-ink">
            {linksSettings ? (
              <>
                {error.slice(0, -settingsSuffix.length)} in{" "}
                <Link
                  href="/settings"
                  className="rounded-inner underline underline-offset-2 focus-ring hover:text-ink"
                >
                  Settings
                </Link>
                .
              </>
            ) : (
              error
            )}
          </span>
        ) : null
      }
    >
      <ItemCell stacked align="end">
        <span>
          {formatAgo((now.getTime() - run.startedAt.getTime()) / 60_000)}
        </span>
        {run.status === "running" ? (
          <Spinner size="sm" label="Running" />
        ) : duration === null ? null : (
          <span>{duration}</span>
        )}
      </ItemCell>
    </AnimatedItem>
  );
}
