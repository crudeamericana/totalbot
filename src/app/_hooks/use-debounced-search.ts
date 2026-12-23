"use client";

import { useRef, useState } from "react";

// The same pause everywhere an app search runs, so the grid and the panel feel alike.
const searchDelayMs = 250;

/** The search box's text right away, and the search to run once typing pauses. */
export const useDebouncedSearch = () => {
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const change = (next: string) => {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSearch(next.trim()), searchDelayMs);
  };
  const clear = () => {
    clearTimeout(timer.current);
    setText("");
    setSearch("");
  };
  return { text, search, change, clear };
};
