"use client";

import { createStickToBottom } from "@ui-sdk/core";
import { useCallback, useState, useSyncExternalStore } from "react";

/**
 * Keeps a scroller pinned to its end while content streams in, until the reader scrolls up.
 * `scrollerRef` goes on the scrolling element; `state.following` is false once they have scrolled away.
 */
export const useStickToBottom = () => {
  const [log] = useState(() => createStickToBottom());
  const state = useSyncExternalStore(log.subscribe, log.get, log.get);
  const scrollerRef = useCallback(
    (scroller: HTMLDivElement | null) =>
      scroller === null ? undefined : log.connect(scroller),
    [log],
  );
  return {
    state,
    scrollerRef,
    scrollToBottom: () => log.scrollToBottom({ behavior: "smooth" }),
  };
};
