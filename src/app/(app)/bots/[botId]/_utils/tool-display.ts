import { z } from "zod";

// What Composio's own tools take, as far as the chat reads them. Other tools match none of these.
const thought = z.object({ thought: z.string().min(1) });
const multiExecute = z.object({
  thought: z.string().optional(),
  tools: z.array(z.object({ tool_slug: z.string().optional() })),
});
const manageConnections = z.object({
  toolkits: z.array(
    z
      .union([z.string(), z.object({ name: z.string() })])
      .transform((item) => (typeof item === "string" ? item : item.name)),
  ),
});
const bash = z.object({ command: z.string() });
const query = z.object({ query: z.string().min(1) });

/** How the chat marks a tool call: by the apps it reaches, or by the kind of step it is. */
export type ToolIconKind = "search" | "terminal" | "apps" | "plain";

const clip = (text: string, length: number) =>
  text.length > length ? `${text.slice(0, length)}…` : text;

/** The app a tool slug belongs to: `GMAIL_SEND_EMAIL` is `gmail`. */
const appOf = (toolSlug: string) =>
  toolSlug.split("__").at(-1)?.split("_")[0]?.toLowerCase();

/** Where a call is: still under way, finished, or finished with a failure. */
export type ToolStatus = "running" | "done" | "failed";

/** One step's wording for each status, so a finished row never reads as if it were still going. */
const phrase = (
  status: ToolStatus,
  running: string,
  done: string,
  failed: string,
) => (status === "running" ? running : status === "done" ? done : failed);

/**
 * A plain-language line for what a call is doing or did, in the dashboard's wording: the bot's own
 * stated thought where it gave one (its own words, so left as they are), else what the step is.
 * Undefined when there is nothing better than its name.
 */
export const describeTool = (
  name: string,
  input: unknown,
  status: ToolStatus = "running",
): string | undefined => {
  if (name === "local_toolbox")
    return phrase(
      status,
      "Checking available tools",
      "Checked available tools",
      "Couldn’t check available tools",
    );
  if (name.endsWith("SEARCH_TOOLS"))
    return phrase(
      status,
      "Looking for the right tool",
      "Found the right tool",
      "Couldn't find the right tool",
    );
  if (name.endsWith("MULTI_EXECUTE_TOOL")) {
    const parsed = multiExecute.safeParse(input).data;
    if (parsed?.thought) return parsed.thought;
    const count = parsed?.tools.length ?? 0;
    const tools = count === 1 ? "a tool" : `${count} tools`;
    if (count > 0)
      return phrase(
        status,
        `Running ${tools}`,
        `Ran ${tools}`,
        `Couldn't run ${tools}`,
      );
  }
  if (name.endsWith("MANAGE_CONNECTIONS")) {
    const toolkits = manageConnections.safeParse(input).data?.toolkits;
    const apps = toolkits?.join(", ");
    if (apps)
      return phrase(
        status,
        `Checking the connection to ${apps}`,
        `Checked the connection to ${apps}`,
        `Couldn't check the connection to ${apps}`,
      );
  }
  if (name.endsWith("REMOTE_BASH_TOOL")) {
    const command = bash.safeParse(input).data?.command;
    if (command) return clip(command, 80);
  }
  const stated =
    thought.safeParse(input).data?.thought ??
    query.safeParse(input).data?.query;
  if (stated !== undefined) return clip(stated, 120);
  if (name.endsWith("REMOTE_WORKBENCH"))
    return phrase(
      status,
      "Running code in its workspace",
      "Ran code in its workspace",
      "Couldn't run code in its workspace",
    );
  return undefined;
};

/** The apps a call reaches, for their logos: named connections, or the apps behind each tool it runs. */
export const toolApps = (name: string, input: unknown): string[] => {
  const toolkits = manageConnections.safeParse(input).data?.toolkits;
  if (toolkits)
    return [...new Set(toolkits.map((toolkit) => toolkit.toLowerCase()))];
  const tools = multiExecute.safeParse(input).data?.tools;
  if (tools) {
    const apps = tools.flatMap(({ tool_slug }) => {
      const app = tool_slug === undefined ? undefined : appOf(tool_slug);
      return app === undefined || app === "" ? [] : [app];
    });
    return [...new Set(apps)];
  }
  if (name.startsWith("COMPOSIO_") || !/^[A-Z0-9]+_[A-Z0-9_]+$/.test(name))
    return [];
  const app = appOf(name);
  return app === undefined ? [] : [app];
};

/** Which mark a call gets when it reaches no app. */
export const toolIconKind = (name: string, apps: string[]): ToolIconKind => {
  if (apps.length > 0) return "apps";
  if (name === "local_toolbox" || name.endsWith("SEARCH_TOOLS"))
    return "search";
  if (name.endsWith("REMOTE_WORKBENCH") || name.endsWith("REMOTE_BASH_TOOL"))
    return "terminal";
  return "plain";
};

/** Composio's logo for an app, drawn for a light page or a dark one. */
export const appLogoUrl = (app: string, theme: "light" | "dark") =>
  `https://logos.composio.dev/api/${encodeURIComponent(app)}${theme === "dark" ? "?theme=dark" : ""}`;
