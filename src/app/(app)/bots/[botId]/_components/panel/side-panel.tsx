"use client";

import { motion as animated } from "motion/react";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useSyncExternalStore } from "react";

import { usePanelOpen } from "~/app/(app)/_hooks/use-panel-open";
import { usePrefersReducedMotion } from "~/app/_hooks/use-prefers-reduced-motion";
import { IconButton } from "~/design-system/components/button";
import { ScrollArea } from "~/design-system/components/scroll-area";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconXmark } from "~/design-system/icons";
import { cx } from "~/design-system/lib/cx";
import { motion } from "~/styles/motion";

/** The `id` of the panel, for the control that opens it. */
export const sidePanelId = "side-panel";

const subscribeToNothing = () => () => undefined;

/**
 * The page beside a 360 px panel on the right that holds `panel`. The panel opens and closes
 * by animating its width; below 1024 px it covers the chat under the header instead of narrowing it,
 * and Escape or a click on the chat closes it.
 */
export function SidePanel({
  ref,
  panel,
  children,
}: {
  ref?: React.Ref<HTMLDivElement>;
  panel: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen, coversChat] = usePanelOpen();
  const covering = open && coversChat;
  useShortcut("escape", () => setOpen(false), {
    allowInInput: true,
    when: () => covering,
    description: "Close the panel",
  });
  // MotionConfig's reducedMotion stops transforms only, not a width animation.
  const reduceMotion = usePrefersReducedMotion();
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  return (
    <div ref={ref} className="relative flex h-dvh bg-canvas">
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {covering ? (
        // While the panel covers the chat, a click anywhere on the chat closes it, like a sheet's backdrop.
        <div
          aria-hidden
          className="absolute inset-0 z-10"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <animated.aside
        // Remounted once hydrated, so the stored state shows at once instead of animating open on load.
        key={hydrated ? "client" : "server"}
        id={sidePanelId}
        aria-label="Bot panel"
        inert={!open}
        initial={false}
        animate={{ width: open ? 360 : 0 }}
        transition={{
          duration: reduceMotion ? 0 : motion.base,
          ease: motion.ease,
        }}
        className={cx(
          "shrink-0 overflow-hidden bg-canvas max-lg:absolute max-lg:top-0 max-lg:right-0 max-lg:bottom-0 max-lg:z-10",
          open && "max-lg:shadow-high",
        )}
      >
        <div className="relative h-full w-90 border-l border-line">
          <Tooltip content="Close panel">
            <IconButton
              aria-label="Close panel"
              className="absolute top-3 right-3 z-10 rounded-full"
              onClick={() => setOpen(false)}
            >
              <IconXmark />
            </IconButton>
          </Tooltip>
          <ScrollArea className="h-full" viewportClassName="p-4">
            {panel}
          </ScrollArea>
        </div>
      </animated.aside>
    </div>
  );
}
