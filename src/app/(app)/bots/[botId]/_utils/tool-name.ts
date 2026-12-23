import {
  getToolOrDynamicToolName,
  type DynamicToolUIPart,
  type ToolUIPart,
} from "ai";

/** A tool's name as people read it: `GMAIL_FETCH_EMAILS` becomes "gmail fetch emails". */
export const toolName = (part: ToolUIPart | DynamicToolUIPart) =>
  getToolOrDynamicToolName(part).replaceAll("_", " ").toLowerCase();

/** Whether the call is still under way: its input is arriving or it has not answered yet. */
export const toolRunning = (part: ToolUIPart | DynamicToolUIPart) =>
  part.state === "input-streaming" || part.state === "input-available";
