import { describe, expect, it } from "vitest";

import { chooseAppsView } from "~/app/_utils/apps-view";
import { ComposioUnavailableError } from "~/server/composio/errors";
import type { RouterOutputs } from "~/trpc/react";

type ConnectedApp =
  RouterOutputs["connections"]["listAccounts"]["apps"][number];
type ToolkitSummary =
  RouterOutputs["connections"]["listToolkits"]["items"][number];

const gmail = {
  slug: "gmail",
  name: "Gmail",
  custom: false,
  noAuth: false,
  accounts: [{ id: "ca_1", label: "Gmail", status: "active" }],
} satisfies ConnectedApp;

const notion = {
  slug: "notion",
  name: "Notion",
  custom: false,
  noAuth: false,
  accounts: [{ id: "ca_2", label: "Notion", status: "broken" }],
} satisfies ConnectedApp;

const catalog = [
  {
    slug: "github",
    name: "GitHub",
    category: "Developer tools",
    noAuth: false,
  },
  { slug: "gmail", name: "Gmail", category: "Email", noAuth: false },
  { slug: "slack", name: "Slack", category: "Communication", noAuth: false },
] satisfies ToolkitSummary[];

const composioDown = {
  data: {
    code: "SERVICE_UNAVAILABLE" as const,
    httpStatus: 503,
    path: "connections.listAccounts",
    userMessage: new ComposioUnavailableError().userMessage,
    action: undefined,
  },
};

describe("chooseAppsView", () => {
  it("shows the ComposioUnavailableError copy with Try again when the accounts fail", () => {
    expect(
      chooseAppsView({
        search: "",
        connected: { apps: undefined, error: composioDown },
        catalog: {
          items: catalog,
          hasMore: false,
          placeholder: false,
          error: null,
        },
      }),
    ).toEqual({
      kind: "error",
      message: "Couldn't reach Composio. Try again in a minute.",
      action: "Try again",
    });
  });

  it("shows the same error when the catalog fails", () => {
    expect(
      chooseAppsView({
        search: "",
        connected: { apps: [gmail], error: null },
        catalog: {
          items: undefined,
          hasMore: false,
          placeholder: false,
          error: composioDown,
        },
      }),
    ).toMatchObject({ kind: "error", action: "Try again" });
  });

  it("falls back to the offline copy when the request never reached the server", () => {
    expect(
      chooseAppsView({
        search: "",
        connected: { apps: undefined, error: { data: undefined } },
        catalog: {
          items: undefined,
          hasMore: false,
          placeholder: false,
          error: null,
        },
      }),
    ).toMatchObject({
      kind: "error",
      message:
        "We couldn't reach Totalbot. Check your connection and try again.",
    });
  });

  it("is loading until both lists arrive", () => {
    expect(
      chooseAppsView({
        search: "",
        connected: { apps: [gmail], error: null },
        catalog: {
          items: undefined,
          hasMore: false,
          placeholder: false,
          error: null,
        },
      }),
    ).toEqual({ kind: "loading" });
  });

  it("puts connected apps first and does not repeat one the catalog also lists", () => {
    const view = chooseAppsView({
      search: "",
      connected: { apps: [gmail, notion], error: null },
      catalog: {
        items: catalog,
        hasMore: true,
        placeholder: false,
        error: null,
      },
    });
    expect(
      view.kind === "apps" ? view.apps.map(({ slug }) => slug) : [],
    ).toEqual(["gmail", "notion", "github", "slack"]);
  });

  it("keeps whether a catalog app needs sign-in, and a connected one from the catalog does", () => {
    const view = chooseAppsView({
      search: "",
      connected: { apps: [gmail], error: null },
      catalog: {
        items: [
          ...catalog,
          { slug: "hackernews", name: "Hacker News", noAuth: true },
        ],
        hasMore: false,
        placeholder: false,
        error: null,
      },
    });
    expect(
      view.kind === "apps"
        ? view.apps.map(({ slug, noAuth }) => [slug, noAuth])
        : [],
    ).toEqual([
      ["gmail", false],
      ["github", false],
      ["slack", false],
      ["hackernews", true],
    ]);
  });

  it("keeps a custom server that needs no sign-in marked so", () => {
    const wiki = {
      slug: "CUSTOM_WIKI_AAAAA",
      name: "Wiki",
      custom: true,
      noAuth: true,
      accounts: [],
    } satisfies ConnectedApp;
    const view = chooseAppsView({
      search: "",
      connected: { apps: [wiki], error: null },
      catalog: { items: [], hasMore: false, placeholder: false, error: null },
    });
    expect(view.kind === "apps" ? view.apps[0] : undefined).toMatchObject({
      slug: "CUSTOM_WIKI_AAAAA",
      custom: true,
      noAuth: true,
    });
  });

  it("filters connected apps by name while searching", () => {
    const view = chooseAppsView({
      search: " NOT ",
      connected: { apps: [gmail, notion], error: null },
      catalog: { items: [], hasMore: false, placeholder: false, error: null },
    });
    expect(
      view.kind === "apps" ? view.apps.map(({ slug }) => slug) : [],
    ).toEqual(["notion"]);
  });

  it("keeps a connected app the catalog search matched by something other than its name", () => {
    const view = chooseAppsView({
      search: "mail",
      connected: { apps: [notion], error: null },
      catalog: {
        items: [{ slug: "notion", name: "Notion", noAuth: false }],
        hasMore: false,
        placeholder: false,
        error: null,
      },
    });
    expect(
      view.kind === "apps" ? view.apps.map(({ slug }) => slug) : [],
    ).toEqual(["notion"]);
  });

  it("says no apps match when a search finds nothing and there are no more pages", () => {
    expect(
      chooseAppsView({
        search: "zzz",
        connected: { apps: [gmail], error: null },
        catalog: { items: [], hasMore: false, placeholder: false, error: null },
      }),
    ).toEqual({ kind: "no-match" });
  });

  it("keeps an empty result open while more catalog pages remain", () => {
    expect(
      chooseAppsView({
        search: "zzz",
        connected: { apps: [], error: null },
        catalog: { items: [], hasMore: true, placeholder: false, error: null },
      }),
    ).toEqual({ kind: "apps", apps: [] });
  });
});

describe("chooseAppsView while a new search loads", () => {
  it("filters your apps by name only, not by the last search's catalog", () => {
    const view = chooseAppsView({
      search: "zzz",
      connected: { apps: [notion], error: null },
      catalog: {
        items: [
          { slug: "notion", name: "Notion", noAuth: false },
          { slug: "github", name: "GitHub", noAuth: false },
        ],
        hasMore: false,
        placeholder: true,
        error: null,
      },
    });
    expect(
      view.kind === "apps" ? view.apps.map(({ slug }) => slug) : [],
    ).toEqual(["github"]);
  });

  it("does not say no apps match from the last search's results", () => {
    expect(
      chooseAppsView({
        search: "zzz",
        connected: { apps: [], error: null },
        catalog: { items: [], hasMore: false, placeholder: true, error: null },
      }),
    ).toEqual({ kind: "loading" });
  });
});
