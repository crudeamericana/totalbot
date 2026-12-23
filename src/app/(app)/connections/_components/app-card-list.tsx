"use client";

import { AnimatePresence, motion as animated } from "motion/react";

import { AppCard, type CardApp } from "~/app/_components/connections/app-card";
import { cx } from "~/design-system/lib/cx";
import { motion } from "~/styles/motion";

/** One section of the Connections page: a heading, then its apps as a grid of cards. */
export function AppCardList({
  title,
  apps,
  wide = false,
  onRemoveServer,
}: {
  title: string;
  /** Wider cards, for apps whose cards list accounts. */
  wide?: boolean;
  apps: CardApp[];
  onRemoveServer: (app: CardApp) => void;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-label font-medium text-ink-secondary">{title}</h2>
      <ul
        aria-label={title}
        className={cx(
          "grid gap-3",
          wide
            ? "grid-cols-[repeat(auto-fill,minmax(320px,1fr))]"
            : "grid-cols-[repeat(auto-fill,minmax(220px,1fr))]",
        )}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {apps.map((app) => (
            <animated.li
              key={app.slug}
              layout
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: motion.base, ease: motion.ease }}
            >
              <AppCard
                app={app}
                returnTo="/connections"
                onRemoveServer={() => onRemoveServer(app)}
              />
            </animated.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}
