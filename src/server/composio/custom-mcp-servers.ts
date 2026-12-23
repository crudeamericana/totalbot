import "server-only";
import type { AddCustomMcpInput } from "~/server/api/routers/connections/add-custom-mcp.schema";
import { env } from "~/env";
import type { PrismaClient } from "~/generated/prisma/client";
import type { McpAuthScheme } from "~/generated/prisma/enums";
import { composioClient } from "~/server/clients/composio";
import { composioCall } from "~/server/composio/composio-call";
import {
  AccountNotFoundError,
  CustomMcpRejectedError,
} from "~/server/composio/errors";
import { composioUserId } from "~/server/identity";

// Composio's SDK errors carry the HTTP status; anything else has none.
const statusOf = (error: unknown) =>
  error instanceof Error &&
  "status" in error &&
  typeof error.status === "number"
    ? error.status
    : undefined;

// A 4xx is Composio refusing the server; 401 and 429 are about our key and rate, not the URL.
const isRejection = (error: unknown) => {
  const status = statusOf(error);
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    status !== 401 &&
    status !== 429
  );
};

const authSchemeFor = (input: AddCustomMcpInput) => {
  if (input.auth === "api_key") {
    return {
      mode: "API_KEY",
      headers: { Authorization: "Bearer {{generic_api_key}}" },
    } as const;
  }
  if (input.auth === "oauth") {
    const discoveryUrl =
      input.discoveryUrl ??
      new URL("/.well-known/oauth-authorization-server", input.url).toString();
    return { mode: "DCR_OAUTH", discoveryUrl } as const;
  }
  return { mode: "NO_AUTH" } as const;
};

const deleteToolkit = (slug: string) =>
  composioCall("customToolkits.delete", () =>
    composioClient()
      .customToolkits.delete(slug)
      // Already gone counts as deleted.
      .catch((error: unknown) => {
        if (statusOf(error) === 404) return null;
        throw error;
      }),
  );

/**
 * Registers the owner's own MCP server as a Composio toolkit private to them, then saves the row.
 * The connect link is only returned for the redirect; an API key is typed on Composio's page, never here.
 */
export const addCustomMcpServer = async (
  db: PrismaClient,
  ownerId: string,
  input: AddCustomMcpInput,
): Promise<{ slug: string; redirectUrl?: string }> => {
  const authScheme = authSchemeFor(input);
  const created = await composioCall("customToolkits.create", () =>
    composioClient()
      .customToolkits.create({
        name: input.name,
        mcpUrl: input.url,
        authSchemes: [authScheme],
        userId: composioUserId(ownerId),
        // The slug is Composio's, so the return cannot name the app; the page refetches on load.
        callbackUrl: new URL("/connections", env.BETTER_AUTH_URL).toString(),
      })
      .catch((error: unknown) => {
        if (isRejection(error)) throw new CustomMcpRejectedError();
        throw error;
      }),
  );

  try {
    await db.customMcpServer.create({
      data: {
        ownerId,
        toolkitSlug: created.slug,
        name: input.name,
        url: input.url,
        authScheme: authScheme.mode satisfies McpAuthScheme,
        discoveryUrl:
          authScheme.mode === "DCR_OAUTH" ? authScheme.discoveryUrl : null,
      },
    });
  } catch (error) {
    // Without its row the toolkit could never be removed, so take it back; the save's error is what surfaces.
    await deleteToolkit(created.slug).catch(() => null);
    throw error;
  }
  return { slug: created.slug, redirectUrl: created.connectLink?.redirectUrl };
};

/** Deletes one of the owner's servers: Composio's toolkit (its accounts go with it), then the row. */
export const removeCustomMcpServer = async (
  db: PrismaClient,
  ownerId: string,
  slug: string,
): Promise<void> => {
  const server = await db.customMcpServer.findFirst({
    where: { ownerId, toolkitSlug: slug },
  });
  if (!server) throw new AccountNotFoundError();
  await deleteToolkit(server.toolkitSlug);
  await db.customMcpServer.deleteMany({
    where: { ownerId, toolkitSlug: server.toolkitSlug },
  });
};
