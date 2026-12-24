import { describe, expect, it } from "vitest";

import {
  describeTool,
  toolApps,
  toolIconKind,
} from "~/app/(app)/bots/[botId]/_utils/tool-display";

it("labels the local capability check without claiming an external action", () => {
  expect(describeTool("local_toolbox", { group: "routine" }, "running")).toBe(
    "Checking available tools",
  );
  expect(describeTool("local_toolbox", { group: "routine" }, "done")).toBe(
    "Checked available tools",
  );
  expect(toolIconKind("local_toolbox", [])).toBe("search");
});
describe("describeTool", () => {
  it("uses the bot's stated thought, and plain words for known steps", () => {
    expect(
      describeTool("COMPOSIO_REMOTE_WORKBENCH", { thought: "Search the web" }),
    ).toBe("Search the web");
    expect(describeTool("COMPOSIO_SEARCH_TOOLS", {})).toBe(
      "Looking for the right tool",
    );
    expect(
      describeTool("COMPOSIO_MULTI_EXECUTE_TOOL", {
        tools: [{ tool_slug: "GMAIL_SEND" }, { tool_slug: "SLACK_POST" }],
      }),
    ).toBe("Running 2 tools");
    expect(
      describeTool("COMPOSIO_MANAGE_CONNECTIONS", {
        toolkits: ["gmail", { name: "slack" }],
      }),
    ).toBe("Checking the connection to gmail, slack");
  });

  it("words a finished or failed step in the past", () => {
    expect(describeTool("COMPOSIO_SEARCH_TOOLS", {}, "done")).toBe(
      "Found the right tool",
    );
    expect(
      describeTool(
        "COMPOSIO_MULTI_EXECUTE_TOOL",
        { tools: [{ tool_slug: "GMAIL_SEND" }] },
        "done",
      ),
    ).toBe("Ran a tool");
    expect(
      describeTool(
        "COMPOSIO_MANAGE_CONNECTIONS",
        { toolkits: ["gmail"] },
        "failed",
      ),
    ).toBe("Couldn't check the connection to gmail");
    expect(
      describeTool(
        "COMPOSIO_REMOTE_WORKBENCH",
        { code_to_execute: "x" },
        "done",
      ),
    ).toBe("Ran code in its workspace");
  });

  it("names workbench code it gave no thought for", () => {
    expect(
      describeTool("COMPOSIO_REMOTE_WORKBENCH", { code_to_execute: "x" }),
    ).toBe("Running code in its workspace");
  });

  it("gives nothing for a call it cannot describe", () => {
    expect(describeTool("save_memory", { path: "USER.md" })).toBeUndefined();
  });
});

describe("toolApps", () => {
  it("finds the apps a call reaches, once each", () => {
    expect(
      toolApps("COMPOSIO_MULTI_EXECUTE_TOOL", {
        tools: [
          { tool_slug: "GMAIL_FETCH_EMAILS" },
          { tool_slug: "GMAIL_SEND_EMAIL" },
          { tool_slug: "SLACK_SEND_MESSAGE" },
        ],
      }),
    ).toEqual(["gmail", "slack"]);
    expect(toolApps("GITHUB_CREATE_ISSUE", {})).toEqual(["github"]);
  });

  it("finds none for Composio's own steps and the bot's own tools", () => {
    expect(toolApps("COMPOSIO_REMOTE_WORKBENCH", { thought: "x" })).toEqual([]);
    expect(toolApps("update_soul", {})).toEqual([]);
  });
});

describe("toolIconKind", () => {
  it("marks searches and the workbench when no app is reached", () => {
    expect(toolIconKind("COMPOSIO_SEARCH_TOOLS", [])).toBe("search");
    expect(toolIconKind("COMPOSIO_REMOTE_WORKBENCH", [])).toBe("terminal");
    expect(toolIconKind("save_memory", [])).toBe("plain");
    expect(toolIconKind("COMPOSIO_MULTI_EXECUTE_TOOL", ["gmail"])).toBe("apps");
  });
});
