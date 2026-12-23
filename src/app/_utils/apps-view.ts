import type { TRPCClientErrorLike } from "@trpc/client";

import type { CardApp } from "~/app/_components/connections/app-card";
import { offlineMessage } from "~/app/_utils/offline-message";
import type { AppRouter } from "~/server/api/root";
import type { RouterOutputs } from "~/trpc/react";

type ConnectedApp =
  RouterOutputs["connections"]["listAccounts"]["apps"][number];
type ToolkitSummary =
  RouterOutputs["connections"]["listToolkits"]["items"][number];
type Failure = Pick<TRPCClientErrorLike<AppRouter>, "data">;

export type AppsView =
  | { kind: "loading" }
  | { kind: "error"; message: string; action: "Try again" }
  | { kind: "no-match" }
  | { kind: "apps"; apps: CardApp[] };

/**
 * What the Connections grid and the panel's Apps tab show: the first failure, loading until both
 * lists arrive, then your apps first and the catalog after them, each app once. A list is
 * `undefined` until it loads.
 */
export const chooseAppsView = ({
  search,
  connected,
  catalog,
}: {
  search: string;
  connected: { apps: ConnectedApp[] | undefined; error: Failure | null };
  catalog: {
    items: ToolkitSummary[] | undefined;
    hasMore: boolean;
    /** The last search's results, shown while this search loads. */
    placeholder: boolean;
    error: Failure | null;
  };
}): AppsView => {
  // A failed "Show more" keeps the pages already loaded, so only a list with nothing to show fails the view.
  const failure =
    (connected.apps === undefined ? connected.error : null) ??
    (catalog.items === undefined ? catalog.error : null);
  if (failure !== null) {
    return {
      kind: "error",
      message: failure.data?.userMessage ?? offlineMessage,
      action: "Try again",
    };
  }
  if (connected.apps === undefined || catalog.items === undefined) {
    return { kind: "loading" };
  }

  const query = search.trim().toLowerCase();
  const catalogBySlug = new Map(catalog.items.map((item) => [item.slug, item]));
  const connectedSlugs = new Set(connected.apps.map(({ slug }) => slug));
  // The last search's catalog says nothing about this search, so it can't keep an app in.
  const matchedByCatalog = (slug: string) =>
    !catalog.placeholder && catalogBySlug.has(slug);
  const yours = connected.apps.filter(
    (app) =>
      app.name.toLowerCase().includes(query) || matchedByCatalog(app.slug),
  );
  const rest = catalog.items
    .filter(({ slug }) => !connectedSlugs.has(slug))
    .map((item) => ({ ...item, custom: false, accounts: [] }));
  const apps = [...yours, ...rest];

  if (apps.length === 0 && catalog.placeholder) return { kind: "loading" };
  if (apps.length === 0 && query !== "" && !catalog.hasMore) {
    return { kind: "no-match" };
  }
  return { kind: "apps", apps };
};
