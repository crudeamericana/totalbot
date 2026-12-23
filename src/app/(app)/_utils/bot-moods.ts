import type { MascotState } from "~/app/_components/mascot/mascot-state";
import type { ReplyReaction } from "~/app/(app)/bots/[botId]/_utils/reply-reaction";

/** What a bot's own chat is showing that the rest of the page should show too: its thinking or its reaction. */
export type BotMood = Extract<
  MascotState,
  "thinking" | "happy" | "celebrating" | "milestone"
>;

type Entry = {
  thinking: boolean;
  reaction: ReplyReaction;
  greeting: boolean;
  /** A bot just made in the create form: its chat writes its first message out as you arrive. */
  welcome: boolean;
};

const settled: Entry = {
  thinking: false,
  reaction: null,
  greeting: false,
  welcome: false,
};

/** How long a bot looks up, happy to see you, when you open its chat or its side panel. */
const greetingMilliseconds = 1000;

const entries = new Map<string, Entry>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

const entry = (botId: string) => entries.get(botId) ?? settled;

const write = (botId: string, change: Partial<Entry>) => {
  entries.set(botId, { ...entry(botId), ...change });
  listeners.forEach((listener) => listener());
};

// A new timed look replaces the one before it and restarts the clock.
const until = (key: string, ms: number, end: () => void) => {
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      end();
    }, ms),
  );
};

/**
 * Each bot's mood in a chat open on this page, so the rail shows it on that bot's avatar too.
 * Every change starts from an event (a message sent, a reply finished, a bot made or opened);
 * the timed ones end on their own.
 */
export const botMoods = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Thinking while a reply is on its way, else its reaction, else a greeting. */
  get: (botId: string): BotMood | undefined => {
    const { thinking, reaction, greeting } = entry(botId);
    if (thinking) return "thinking";
    return reaction ?? (greeting ? "happy" : undefined);
  },
  reaction: (botId: string) => entry(botId).reaction,
  isWelcome: (botId: string) => entry(botId).welcome,
  setThinking: (botId: string, thinking: boolean) => {
    if (entry(botId).thinking !== thinking) write(botId, { thinking });
  },
  react: (
    botId: string,
    reaction: Exclude<ReplyReaction, null>,
    ms: number,
  ) => {
    write(botId, { reaction });
    until(`${botId}:reaction`, ms, () => write(botId, { reaction: null }));
  },
  greet: (botId: string) => {
    write(botId, { greeting: true });
    until(`${botId}:greeting`, greetingMilliseconds, () =>
      write(botId, { greeting: false }),
    );
  },
  /** A bot just made: it arrives at its milestone and writes out its first message. */
  arrive: (botId: string, ms: number) => {
    write(botId, { welcome: true });
    botMoods.react(botId, "milestone", ms);
  },
  welcomed: (botId: string) => {
    if (entry(botId).welcome) write(botId, { welcome: false });
  },
  /** Its chat closed: the rail goes back to what the bot list says. Returns whether it was thinking. */
  leave: (botId: string) => {
    const { thinking } = entry(botId);
    if (thinking || entry(botId).greeting)
      write(botId, { thinking: false, greeting: false });
    return thinking;
  },
};
