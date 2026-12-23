"use client";

import { useSyncExternalStore } from "react";

import { botMoods } from "~/app/(app)/_utils/bot-moods";

/** This bot's mood in the chat open on this page; none on the server, so hydration matches. */
export function useBotMood(botId: string) {
  return useSyncExternalStore(
    botMoods.subscribe,
    () => botMoods.get(botId),
    () => undefined,
  );
}
