"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { useRef, useState } from "react";

import { useConnect } from "~/app/_hooks/use-connect";
import { useFinishConnect } from "~/app/_hooks/use-finish-connect";
import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { AppCardList } from "~/app/(app)/connections/_components/app-card-list";
import { AppGridSkeleton } from "~/app/(app)/connections/_components/app-grid.skeleton";
import { AppSearch } from "~/app/(app)/connections/_components/app-search";
import {
  RemoveServerDialog,
  type RemovableServer,
} from "~/app/(app)/connections/_components/remove-server-dialog";
import { useDebouncedSearch } from "~/app/_hooks/use-debounced-search";
import { chooseAppsView } from "~/app/_utils/apps-view";
import { loadWhenNear } from "~/app/(app)/connections/_utils/load-when-near";
import {
  toolkitPages,
  toolkitsInput,
} from "~/app/(app)/connections/_utils/toolkit-query";
import { Button } from "~/design-system/components/button";
import { EmptyState } from "~/design-system/components/empty-state";
import { PageHeader } from "~/design-system/components/page";
import { ShowMore } from "~/design-system/components/show-more";
import { IconCloudSlash } from "~/design-system/icons";
import { useTRPC } from "~/trpc/react";

/** The page's header (title, search, Add MCP server), then your apps and Composio's catalog as cards, with more of the catalog on request. */
export function AppGrid() {
  const trpc = useTRPC();
  const showFailure = useShowFailure();
  const { text, search, change, clear } = useDebouncedSearch();
  const searchInput = useRef<HTMLInputElement>(null);
  // A removed server takes its card, so its dialog lives here and focus returns to the search.
  // The server stays set while the dialog animates out.
  const [removingServer, setRemovingServer] = useState<RemovableServer | null>(
    null,
  );
  const [removeServerOpen, setRemoveServerOpen] = useState(false);
  useFinishConnect("/connections");
  const { connect, leaving } = useConnect();
  const accounts = useQuery(trpc.connections.listAccounts.queryOptions());
  // The last results stay while a new search loads, so typing never blanks the grid.
  const toolkits = useInfiniteQuery(
    trpc.connections.listToolkits.infiniteQueryOptions(toolkitsInput(search), {
      ...toolkitPages,
      placeholderData: keepPreviousData,
    }),
  );

  const view = chooseAppsView({
    search,
    connected: { apps: accounts.data?.apps, error: accounts.error },
    catalog: {
      items: toolkits.data?.pages.flatMap((page) => page.items),
      hasMore: toolkits.hasNextPage,
      placeholder: toolkits.isPlaceholderData,
      error: toolkits.error,
    },
  });

  // Apps you have an account in come first, in their own section.
  const apps = view.kind === "apps" ? view.apps : [];
  const connectedApps = apps.filter((app) => app.accounts.length > 0);
  const otherApps = apps.filter((app) => app.accounts.length === 0);
  const removeServer = (server: RemovableServer) => {
    setRemovingServer(server);
    setRemoveServerOpen(true);
  };

  const retry = () => {
    if (accounts.isError) void accounts.refetch();
    if (toolkits.isError) void toolkits.refetch();
  };
  const clearSearch = () => {
    clear();
    searchInput.current?.focus();
  };
  const showMore = () =>
    void toolkits.fetchNextPage().then((result) => {
      if (result.error !== null) showFailure(result.error);
    });

  return (
    <>
      {/* Generic custom app registration is blocked until approval enforcement is available. */}
      <PageHeader
        title="Connections"
        actions={
          <>
            <AppSearch value={text} onChange={change} inputRef={searchInput} />
          </>
        }
      />
      <p className="text-sm text-ink-secondary">
        Gmail labels and upcoming Google Calendar events work with one-time
        approval. Other catalog apps are not available for agent execution yet.
      </p>
      <section
        className="grid gap-3 sm:grid-cols-2"
        aria-label="Supported apps"
      >
        {[
          { slug: "gmail", name: "Gmail", description: "View your labels." },
          {
            slug: "googlecalendar",
            name: "Google Calendar",
            description: "See the next seven days of events.",
          },
        ].map((app) => {
          const connected = accounts.data?.apps.some(
            (a) =>
              a.slug === app.slug &&
              a.accounts.some((a) => a.status === "active"),
          );
          return (
            <div
              key={app.slug}
              className="space-y-2 rounded-xl border border-line p-4"
            >
              <h2 className="font-semibold">{app.name}</h2>
              <p>{app.description}</p>
              {connected ? (
                <p className="text-sm">Connected. Ask ZipBot in chat.</p>
              ) : (
                <Button
                  disabled={accounts.isPending || accounts.isError || leaving}
                  onClick={() =>
                    connect({ toolkit: app.slug, returnTo: "/connections" })
                  }
                >
                  Connect {app.name}
                </Button>
              )}
            </div>
          );
        })}
      </section>
      <div className="flex flex-col gap-4">
        {view.kind === "loading" ? <AppGridSkeleton /> : null}
        {view.kind === "error" ? (
          <EmptyState
            tone="critical"
            icon={<IconCloudSlash />}
            title={view.message}
            actions={<Button onClick={retry}>{view.action}</Button>}
          />
        ) : null}
        {view.kind === "no-match" ? (
          <div className="flex items-center gap-2">
            <p className="text-label text-ink-secondary">No apps match</p>
            <Button variant="ghost" size="sm" onClick={clearSearch}>
              Clear
            </Button>
          </div>
        ) : null}
        {view.kind === "apps" ? (
          <div className="flex flex-col gap-8">
            {connectedApps.length > 0 ? (
              <AppCardList
                title="Connected"
                apps={connectedApps}
                wide
                onRemoveServer={removeServer}
              />
            ) : null}
            {otherApps.length > 0 ? (
              <AppCardList
                title={connectedApps.length > 0 ? "All apps" : "Apps"}
                apps={otherApps}
                onRemoveServer={removeServer}
              />
            ) : null}
          </div>
        ) : null}
        {view.kind === "apps" && toolkits.hasNextPage ? (
          <ShowMore
            // Loads as you scroll near the end; the button stays for the keyboard and for a retry.
            ref={loadWhenNear(
              showMore,
              !toolkits.isFetchingNextPage && !toolkits.isFetchNextPageError,
            )}
            loading={toolkits.isFetchingNextPage}
            onClick={showMore}
          />
        ) : null}
        {removingServer === null ? null : (
          <RemoveServerDialog
            server={removingServer}
            open={removeServerOpen}
            onOpenChange={setRemoveServerOpen}
            finalFocus={searchInput}
          />
        )}
      </div>
    </>
  );
}
