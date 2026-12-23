import "server-only";
import { vi } from "vitest";

type Page<Item> = {
  items: Item[];
  next_cursor: string | null;
  total_items: number;
};

const emptyPage = { items: [], next_cursor: null, total_items: 0 };

const toolkitsList = vi.fn(
  async (_query: object): Promise<Page<object>> => emptyPage,
);
const toolkitsRetrieveMulti = vi.fn(
  async (_body: object): Promise<{ items: object[] }> => ({ items: [] }),
);
const listAccounts = vi.fn(
  async (
    _query: object,
  ): Promise<{ items: object[]; nextCursor?: string; totalPages: number }> => ({
    items: [],
    totalPages: 1,
  }),
);
const deleteAccount = vi.fn(async (_id: string) => ({ success: true }));
const updateAccount = vi.fn(async (_id: string, _body: object) => ({
  status: "success",
}));
const authorize = vi.fn(async (_toolkit: string, _options: object) => ({
  redirectUrl: "https://connect.example/link",
  id: "ca_new",
}));
const createSession = vi.fn(async (_userId: string, _config: object) => ({
  authorize,
}));
const createCustomToolkit = vi.fn(
  async (
    _params: object,
  ): Promise<{
    slug: string;
    connectLink: {
      redirectUrl: string;
      expiresAt: string;
      connectedAccountId: string;
    } | null;
  }> => ({ slug: "CUSTOM_EXAMPLE_AB12C", connectLink: null }),
);
const deleteCustomToolkit = vi.fn(async (slug: string) => ({
  slug,
  deleted: true,
  revokeJobIds: [],
  authConfigsDeleted: 1,
  connectedAccountsDeleted: 0,
}));

/**
 * Composio's client for Connections, faked at its boundary. Use it from a `vi.mock("~/server/clients/composio")`
 * factory as `composioClient: fakeComposio.client`; `reset` restores the defaults between tests.
 */
export const fakeComposio = {
  toolkitsList,
  toolkitsRetrieveMulti,
  listAccounts,
  deleteAccount,
  updateAccount,
  authorize,
  createSession,
  createCustomToolkit,
  deleteCustomToolkit,
  account: (options: {
    id: string;
    toolkit: string;
    status: "ACTIVE" | "INITIATED" | "INITIALIZING" | "FAILED" | "EXPIRED";
    createdAt: string;
    alias?: string;
    displayName?: string;
    statusReason?: string;
  }) => ({
    id: options.id,
    status: options.status,
    statusReason: options.statusReason ?? null,
    toolkit: { slug: options.toolkit },
    alias: options.alias,
    wordId: `word-${options.id}`,
    state: {
      authScheme: "OAUTH2",
      val: { displayName: options.displayName },
    },
    createdAt: options.createdAt,
    updatedAt: options.createdAt,
    isDisabled: false,
    authConfig: { id: "ac_example" },
  }),
  toolkit: (options: {
    slug: string;
    name: string;
    managed?: boolean;
    noAuth?: boolean;
    custom?: boolean;
  }) => ({
    slug: options.slug,
    type: options.custom ? "custom" : "native",
    name: options.name,
    // Composio sends an object here on every toolkit, never a boolean.
    deprecated: { toolkitId: `toolkit-id-${options.slug}` },
    no_auth: options.noAuth ?? false,
    composio_managed_auth_schemes: options.managed === false ? [] : ["OAUTH2"],
    meta: {
      logo: `https://logos.example/${options.slug}.png`,
      categories: [{ id: "productivity", name: "Productivity" }],
    },
  }),
  /** What `session.authorize` throws for an app that needs no sign-in: Composio's 400 with code 4326. */
  noAuthRefusal: (slug: string) =>
    Object.assign(new Error("400 Toolkit does not require authentication."), {
      status: 400,
      error: {
        error: {
          message: `Toolkit ${slug} does not require authentication.`,
          code: 4326,
          slug: "ToolRouterV2_ToolkitsIsNoAuth",
        },
      },
    }),
  client: () => ({
    getClient: () => ({
      toolkits: { list: toolkitsList, retrieveMulti: toolkitsRetrieveMulti },
    }),
    connectedAccounts: {
      list: listAccounts,
      delete: deleteAccount,
      update: updateAccount,
    },
    create: createSession,
    customToolkits: {
      create: createCustomToolkit,
      delete: deleteCustomToolkit,
    },
  }),
  // mockReset restores each fake's own implementation and drops queued once-values.
  reset: () => {
    for (const mock of [
      toolkitsList,
      toolkitsRetrieveMulti,
      listAccounts,
      deleteAccount,
      updateAccount,
      authorize,
      createSession,
      createCustomToolkit,
      deleteCustomToolkit,
    ]) {
      mock.mockReset();
    }
  },
};
