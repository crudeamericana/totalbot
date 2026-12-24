import "server-only";
import type { Tool, ToolSet } from "ai";
import { catchToolErrors } from "~/server/agent/_utils/catch-tool-errors";
import { DuplicateToolError } from "~/server/agent/errors";

export type BotTools = Partial<
  Record<
    | "create_routine"
    | "update_routine"
    | "delete_routine"
    | "list_routines"
    | "deliver_output"
    | "find_triggers"
    | "subscribe_trigger"
    | "list_triggers"
    | "delete_trigger"
    | "update_soul"
    | "computer_create_job"
    | "computer_get_job"
    | "app_request_gmail_labels"
    | "app_request_calendar_events"
    | "app_get_action"
    | "list_specialists"
    | "ask_specialist"
    | "mail_request"
    | "mail_get_action",
    Tool
  >
>;

/** The turn's tools in order: Composio, memory, then bot tools. Two tools may not share a name. */
export const buildTools = (sources: {
  composio: ToolSet;
  memory: ToolSet;
  bot: BotTools;
}): ToolSet => {
  const sourceOf = new Map<string, string>();
  for (const [source, tools] of Object.entries(sources)) {
    for (const name of Object.keys(tools)) {
      const earlier = sourceOf.get(name);
      if (earlier !== undefined)
        throw new DuplicateToolError(name, earlier, source);
      sourceOf.set(name, source);
    }
  }
  return catchToolErrors({
    ...sources.composio,
    ...sources.memory,
    ...sources.bot,
  });
};
