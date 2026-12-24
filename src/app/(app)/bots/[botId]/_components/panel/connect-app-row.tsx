"use client";

import { motion as animated } from "motion/react";

import { AppLogo } from "~/app/_components/connections/app-logo";
import { useConnect } from "~/app/_hooks/use-connect";
import { Button } from "~/design-system/components/button";
import { Item, ItemActions } from "~/design-system/components/item-list";
import { motion } from "~/styles/motion";
import type { RouterInputs, RouterOutputs } from "~/trpc/react";

// The row is the list's `li`, so it animates itself as results come and go.
const AnimatedItem = animated.create(Item);

type ToolkitSummary =
  RouterOutputs["connections"]["listToolkits"]["items"][number];

/**
 * An app with no accounts in the Apps tab: a search result, or a server with no sign-in. Connect
 * sends the person to Composio and back to `returnTo`; an app with no sign-in reads Ready.
 */
export function ConnectAppRow({
  app,
  returnTo,
}: {
  app: Pick<ToolkitSummary, "slug" | "name" | "logoUrl" | "noAuth">;
  returnTo: RouterInputs["connections"]["connect"]["returnTo"];
}) {
  const { connect, leaving } = useConnect();
  const supported = app.slug === "gmail" || app.slug === "googlecalendar";

  return (
    <AnimatedItem
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: motion.base, ease: motion.ease }}
      media={<AppLogo name={app.name} logoUrl={app.logoUrl} />}
      title={
        <span className="block truncate" title={app.name}>
          {app.name}
        </span>
      }
      description={
        !supported ? "Not supported yet" : app.noAuth ? "Ready" : null
      }
    >
      <ItemActions>
        {app.noAuth || !supported ? null : (
          <Button
            loading={leaving}
            onClick={() => connect({ toolkit: app.slug, returnTo })}
          >
            Connect
          </Button>
        )}
      </ItemActions>
    </AnimatedItem>
  );
}
