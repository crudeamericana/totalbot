"use client";

import { useSyncExternalStore } from "react";

const format = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const subscribe = () => () => {};

/** The time of a day's first message, centred above it. Drawn after hydration so server and browser time zones cannot disagree. */
export function DayStamp({ at }: { at: Date }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!hydrated) return null;
  return (
    <time
      dateTime={at.toISOString()}
      className="self-center text-caption text-ink-secondary"
    >
      {format.format(at)}
    </time>
  );
}
