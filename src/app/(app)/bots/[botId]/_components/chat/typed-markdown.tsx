"use client";

import { useCallback, useState } from "react";

import { MessageMarkdown } from "~/app/(app)/bots/[botId]/_components/chat/message-markdown";

/** How long each word takes to appear while a message types itself out. */
const wordMilliseconds = 55;

/**
 * `text` written out a word at a time as if the bot were writing it now, as a new bot does with its
 * first message. `onDone` runs once every word is out; keep it stable, since a new one starts over.
 */
export function TypedMarkdown({
  text,
  onDone,
}: {
  text: string;
  onDone: () => void;
}) {
  const words = text.split(/(?<=\s)/);
  const total = words.length;
  const [shown, setShown] = useState(0);
  // The writing runs while the message is on the page: it starts as the element arrives and stops if it leaves.
  const write = useCallback(() => {
    const written = { words: 0 };
    setShown(0);
    const timer = setInterval(() => {
      written.words += 1;
      setShown(written.words);
      if (written.words < total) return;
      clearInterval(timer);
      onDone();
    }, wordMilliseconds);
    return () => clearInterval(timer);
  }, [total, onDone]);
  return (
    <div ref={write}>
      <MessageMarkdown
        text={words.slice(0, shown).join("")}
        streaming={shown < total}
      />
    </div>
  );
}
