import type { ChannelContext } from "../../channel-setup.ts";

/** Runs `work` once per ChannelContext, so iMessage and Telegram, which share one Photon project and webhook, set them up once per run. Each setup step builds one context for all its channels. */
export function oncePerContext<T>(
  work: (ctx: ChannelContext) => Promise<T>,
): (ctx: ChannelContext) => Promise<T> {
  const runs = new WeakMap<ChannelContext, Promise<T>>();
  return (ctx) => {
    const known = runs.get(ctx);
    if (known !== undefined) return known;
    const run = work(ctx);
    runs.set(ctx, run);
    return run;
  };
}
