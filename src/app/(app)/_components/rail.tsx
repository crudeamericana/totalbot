"use client";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion as animated } from "motion/react";
import Link from "next/link";
import { Activity } from "lucide-react";
import { useParams, usePathname } from "next/navigation";

import {
  AccountMenu,
  type AccountUser,
} from "~/app/(app)/_components/account-menu";
import { RailBot } from "~/app/(app)/_components/rail-bot";
import { IconButton } from "~/design-system/components/button";
import { Tooltip } from "~/design-system/components/tooltip";
import {
  IconCircleWarning,
  IconBlocks,
  IconBlocksFill,
} from "~/design-system/icons";
import { motion } from "~/styles/motion";
import { useTRPC } from "~/trpc/react";

const workingRefetchMilliseconds = 3000;

/** The signed-in app's left column: every bot's mascot, a new bot, then Settings. */
export function Rail({ user }: { user: AccountUser }) {
  const trpc = useTRPC();
  // While a bot works away from its chat, check back so the rail stops its thinking when it finishes.
  const bots = useQuery(
    trpc.bots.list.queryOptions(undefined, {
      refetchInterval: (query) =>
        query.state.data?.some((bot) => bot.working) === true
          ? workingRefetchMilliseconds
          : false,
    }),
  );
  const { botId } = useParams<{ botId?: string }>();
  const pathname = usePathname();
  const inSettings = pathname.startsWith("/settings");
  const inConnections = pathname.startsWith("/connections");
  const visible = (bots.data ?? []).filter(
    (bot) => bot.isMain || bot.id === botId,
  );

  return (
    <nav
      aria-label="Main"
      className="sticky top-0 flex h-dvh w-20 shrink-0 flex-col items-center gap-2 border-r border-line py-3"
    >
      {bots.isError ? (
        <Tooltip content="Your bots didn't load" side="right">
          <IconButton
            size="lg"
            aria-label="Reload your bots"
            className="text-critical-ink"
            onClick={() => void bots.refetch()}
          >
            <IconCircleWarning />
          </IconButton>
        </Tooltip>
      ) : (
        <ul
          aria-label="Your assistant"
          className="flex min-h-0 flex-col items-center gap-2 overflow-y-auto p-1"
        >
          <AnimatePresence initial={false}>
            {visible.map((bot) => (
              <animated.li
                key={bot.id}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: motion.base, ease: motion.ease }}
              >
                <RailBot bot={bot} selected={bot.id === botId} />
              </animated.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <Tooltip content="Connect apps" side="right">
        <IconButton
          size="lg"
          aria-label="Connect apps"
          aria-current={inConnections ? "page" : undefined}
          className="mt-auto aria-[current=page]:bg-wash-strong aria-[current=page]:text-ink"
          render={<Link href="/connections" />}
        >
          {inConnections ? <IconBlocksFill /> : <IconBlocks />}
        </IconButton>
      </Tooltip>
      <Tooltip content="Activity" side="right">
        <IconButton
          size="lg"
          aria-label="Activity"
          aria-current={pathname.startsWith("/activity") ? "page" : undefined}
          className="aria-[current=page]:bg-wash-strong aria-[current=page]:text-ink"
          render={<Link href="/activity" />}
        >
          <Activity />
        </IconButton>
      </Tooltip>
      <AccountMenu user={user} inSettings={inSettings} />
    </nav>
  );
}
