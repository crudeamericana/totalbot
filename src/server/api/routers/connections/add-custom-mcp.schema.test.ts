import { describe, expect, it } from "vitest";

import { addCustomMcpInput } from "~/server/api/routers/connections/add-custom-mcp.schema";

const issuesOf = (input: { name: string; url: string }) => {
  const result = addCustomMcpInput.safeParse({ ...input, auth: "none" });
  return result.success
    ? []
    : result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
};

const url = "https://mcp.example/mcp";

describe("addCustomMcpInput", () => {
  it("accepts a name of 60 characters", () => {
    expect(issuesOf({ name: "a".repeat(60), url })).toEqual([]);
  });

  it("asks for a shorter name past 60 characters", () => {
    expect(issuesOf({ name: "a".repeat(61), url })).toEqual([
      { path: "name", message: "Use 60 characters or fewer" },
    ]);
  });

  it("asks for a name and an https URL", () => {
    expect(issuesOf({ name: " ", url: "http://mcp.example/mcp" })).toEqual([
      { path: "name", message: "Enter a name" },
      { path: "url", message: "Use an https URL" },
    ]);
  });
});
