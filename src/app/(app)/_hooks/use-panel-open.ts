"use client";

import { useSyncExternalStore } from "react";

const storageKey = "botstack:panel-open";
const changeEvent = "botstack:panel-open-change";
const wideQuery = "(min-width: 1024px)";
// This page view's choices: the wide one for when storage is blocked, and the narrow one, which is never stored.
const chosen: { open?: boolean; narrowOpen?: boolean } = {};

const subscribe = (onChange: () => void) => {
  const wide = window.matchMedia(wideQuery);
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);
  wide.addEventListener("change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
    wide.removeEventListener("change", onChange);
  };
};

const isWide = () => window.matchMedia(wideQuery).matches;

const readOpen = () => {
  // Below 1024 px the panel covers the chat, so it starts closed whatever was chosen on a wide screen.
  if (!isWide()) return chosen.narrowOpen ?? false;
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === "true" || stored === "false") return stored === "true";
  } catch {
    // Blocked storage falls back to this page view's choice.
  }
  return chosen.open ?? false;
};

const writeOpen = (open: boolean) => {
  if (isWide()) {
    chosen.open = open;
    try {
      localStorage.setItem(storageKey, String(open));
    } catch {
      // `chosen` still holds it for this page view.
    }
  } else {
    chosen.narrowOpen = open;
  }
  window.dispatchEvent(new Event(changeEvent));
};

/**
 * Whether the side panel is open, whether it covers the chat (below 1024 px), and the setter.
 * Wide screens keep the choice per browser and closed by default; narrow ones start closed and store nothing.
 * The server and hydration render it closed, since only the browser knows the stored choice and the width.
 */
export const usePanelOpen = (): [
  open: boolean,
  setOpen: (open: boolean) => void,
  coversChat: boolean,
] => [
  useSyncExternalStore(subscribe, readOpen, () => false),
  writeOpen,
  useSyncExternalStore(
    subscribe,
    () => !isWide(),
    () => false,
  ),
];
