import { getToolOrDynamicToolName } from "ai";
import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { z } from "zod";

import { ToolIcon } from "~/app/(app)/bots/[botId]/_components/chat/tool-icon";
import {
  describeTool,
  toolApps,
  toolIconKind,
} from "~/app/(app)/bots/[botId]/_utils/tool-display";
import {
  toolName,
  toolRunning,
} from "~/app/(app)/bots/[botId]/_utils/tool-name";
import { cx } from "~/design-system/lib/cx";

// Tools answer `{ ok: false, message }` when they fail, so the model can explain it.
const failedResult = z.object({ ok: z.literal(false) });

/** One tool call in a reply, as a line of its own: the apps it reached and what it did, in plain words. */
export function ToolActivity({
  part,
}: {
  part: ToolUIPart | DynamicToolUIPart;
}) {
  const rawName = getToolOrDynamicToolName(part);
  const running = toolRunning(part);
  const failed =
    part.state === "output-error" ||
    (part.state === "output-available" &&
      failedResult.safeParse(part.output).success);
  const apps = toolApps(rawName, part.input);
  const label =
    describeTool(
      rawName,
      part.input,
      running ? "running" : failed ? "failed" : "done",
    ) ??
    (running
      ? `Using ${toolName(part)}`
      : failed
        ? `Couldn't use ${toolName(part)}`
        : `Used ${toolName(part)}`);

  return (
    <p className="flex max-w-full items-center gap-2 py-0.5 text-label [&_svg]:size-4 [&_svg]:shrink-0">
      <span className="flex size-4 items-center justify-center text-ink-tertiary">
        <ToolIcon
          kind={toolIconKind(rawName, apps)}
          apps={apps}
          running={running}
          failed={failed}
        />
      </span>
      <span
        className={cx(
          "min-w-0 truncate first-letter:uppercase",
          failed ? "text-caution-ink" : "text-ink-secondary",
        )}
      >
        {label}
      </span>
    </p>
  );
}
