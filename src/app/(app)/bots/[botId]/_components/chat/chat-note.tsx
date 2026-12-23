import { IconCircleInfo } from "~/design-system/icons";

/** A sentence about the turn rather than from the bot: why it failed, stopped or could not start, and what to do. */
export function ChatNote({ text }: { text: string }) {
  return (
    <p className="flex w-fit max-w-full items-start gap-2 rounded-box border border-line bg-sunken px-3 py-2 text-body text-pretty text-ink-secondary [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-tertiary">
      <IconCircleInfo />
      {text}
    </p>
  );
}
