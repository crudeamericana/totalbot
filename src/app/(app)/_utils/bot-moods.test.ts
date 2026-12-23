import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { botMoods } from "~/app/(app)/_utils/bot-moods";

describe("botMoods", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runAllTimers();
    botMoods.leave("pip");
    botMoods.welcomed("pip");
    vi.useRealTimers();
  });

  it("thinks while a reply is on its way, over any reaction or greeting", () => {
    botMoods.greet("pip");
    botMoods.react("pip", "happy", 2000);
    botMoods.setThinking("pip", true);
    expect(botMoods.get("pip")).toBe("thinking");
    botMoods.setThinking("pip", false);
    expect(botMoods.get("pip")).toBe("happy");
  });

  it("ends a reaction after its own length, and a new one restarts the clock", () => {
    botMoods.react("pip", "happy", 2000);
    vi.advanceTimersByTime(1500);
    botMoods.react("pip", "celebrating", 4200);
    vi.advanceTimersByTime(1000);
    expect(botMoods.reaction("pip")).toBe("celebrating");
    vi.advanceTimersByTime(3200);
    expect(botMoods.reaction("pip")).toBeNull();
    expect(botMoods.get("pip")).toBeUndefined();
  });

  it("greets for a second", () => {
    botMoods.greet("pip");
    expect(botMoods.get("pip")).toBe("happy");
    vi.advanceTimersByTime(1000);
    expect(botMoods.get("pip")).toBeUndefined();
  });

  it("brings a new bot in at its milestone, writing out its first message until told it is done", () => {
    botMoods.arrive("pip", 4200);
    expect(botMoods.get("pip")).toBe("milestone");
    expect(botMoods.isWelcome("pip")).toBe(true);
    botMoods.welcomed("pip");
    expect(botMoods.isWelcome("pip")).toBe(false);
  });

  it("on leaving, drops thinking and the greeting and says whether it was thinking", () => {
    botMoods.greet("pip");
    botMoods.setThinking("pip", true);
    expect(botMoods.leave("pip")).toBe(true);
    expect(botMoods.get("pip")).toBeUndefined();
    expect(botMoods.leave("pip")).toBe(false);
  });

  it("tells subscribers about each change", () => {
    const listener = vi.fn();
    const unsubscribe = botMoods.subscribe(listener);
    botMoods.setThinking("pip", true);
    botMoods.setThinking("pip", true);
    unsubscribe();
    botMoods.setThinking("pip", false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
