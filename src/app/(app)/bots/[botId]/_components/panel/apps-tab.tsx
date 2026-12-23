"use client";

import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { AnimatePresence, motion as animated } from "motion/react";
import Link from "next/link";
import { useRef, useState } from "react";

import { AppRow } from "~/app/(app)/bots/[botId]/_components/panel/app-row";
import { ConnectAppRow } from "~/app/(app)/bots/[botId]/_components/panel/connect-app-row";
import { RemoveAccountDialog } from "~/app/_components/connections/remove-account-dialog";
import { useDebouncedSearch } from "~/app/_hooks/use-debounced-search";
import { chooseAppsView } from "~/app/_utils/apps-view";
import { Accordion } from "~/design-system/components/accordion";
import { Alert } from "~/design-system/components/alert";
import { Button } from "~/design-system/components/button";
import { Input } from "~/design-system/components/input";
import { ItemList } from "~/design-system/components/item-list";
import { Skeleton } from "~/design-system/components/skeleton";
import { IconChevronRight, IconSearch } from "~/design-system/icons";
import { motion } from "~/styles/motion";
import type { ConnectedAccount } from "~/server/api/routers/connections/list-accounts.schema";
import { useTRPC } from "~/trpc/react";

/**
 * Your apps, each opening to its accounts, and a search over Composio's catalog whose results
 * connect in place. Connecting comes back to this bot's page; everything else is on Connections.
 */
export function AppsTab({ botId }: { botId: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const returnTo = `/bots/${botId}`;
  const { text, search, change, clear } = useDebouncedSearch();
  const searchInput = useRef<HTMLInputElement>(null);
  const yourApps = useRef<HTMLDivElement>(null);
  // The dialog lives here, above the rows: removing an app's last account takes the app's row
  // away while the dialog closes. The account stays set while the dialog animates out.
  const [removing, setRemoving] = useState<{
    slug: string;
    account: ConnectedAccount;
  } | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const accounts = useQuery(trpc.connections.listAccounts.queryOptions());
  // One page of results: the panel is for a quick connect, and Browse all apps has the rest.
  const toolkits = useQuery({
    ...trpc.connections.listToolkits.queryOptions({ search }),
    enabled: search !== "",
    placeholderData: keepPreviousData,
  });

  const view = chooseAppsView({
    search,
    connected: { apps: accounts.data?.apps, error: accounts.error },
    catalog:
      search === ""
        ? { items: [], hasMore: false, placeholder: false, error: null }
        : {
            items: toolkits.data?.items,
            hasMore: false,
            placeholder: toolkits.isPlaceholderData,
            error: toolkits.error,
          },
  });
  const apps = view.kind === "apps" ? view.apps : [];
  const withAccounts = apps.filter(({ accounts }) => accounts.length > 0);
  const withoutAccounts = apps.filter(({ accounts }) => accounts.length === 0);

  const retry = () => {
    if (accounts.isError) void accounts.refetch();
    if (toolkits.isError) void toolkits.refetch();
  };
  const clearSearch = () => {
    clear();
    searchInput.current?.focus();
  };
  // Back to the app's row while the data still has its accounts, else to the search. Decided from
  // the cache, not the DOM: a row that is animating out is still in the page but about to go.
  const afterRemove = () => {
    const stillYours = queryClient
      .getQueryData(trpc.connections.listAccounts.queryKey())
      ?.apps.some(
        (app) => app.slug === removing?.slug && app.accounts.length > 0,
      );
    if (removing === null || stillYours !== true) return searchInput.current;
    return (
      yourApps.current?.querySelector<HTMLElement>(
        `[data-app-trigger="${CSS.escape(removing.slug)}"]`,
      ) ?? searchInput.current
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {view.kind === "apps" && apps.length === 0 && search === "" ? (
        <p className="text-label text-ink-secondary">No apps yet</p>
      ) : null}
      <Input
        ref={searchInput}
        type="search"
        aria-label="Search apps"
        placeholder="Search apps"
        iconStart={<IconSearch />}
        value={text}
        onValueChange={change}
      />
      {view.kind === "loading" ? (
        <Skeleton radius="box" className="h-28" />
      ) : null}
      {view.kind === "error" ? (
        <Alert
          tone="critical"
          actions={
            <Button size="sm" onClick={retry}>
              {view.action}
            </Button>
          }
        >
          {view.message}
        </Alert>
      ) : null}
      {view.kind === "no-match" ? (
        <div className="flex items-center gap-2">
          <p className="text-label text-ink-secondary">No apps match</p>
          <Button variant="ghost" size="sm" onClick={clearSearch}>
            Clear
          </Button>
        </div>
      ) : null}
      {withAccounts.length > 0 ? (
        <Accordion ref={yourApps} variant="contained" multiple>
          <AnimatePresence initial={false}>
            {withAccounts.map((app) => (
              <animated.div
                key={app.slug}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: motion.base, ease: motion.ease }}
                className="border-b border-line last:border-b-0"
              >
                <AppRow
                  app={app}
                  returnTo={returnTo}
                  onRemoveAccount={(account) => {
                    setRemoving({ slug: app.slug, account });
                    setRemoveOpen(true);
                  }}
                />
              </animated.div>
            ))}
          </AnimatePresence>
        </Accordion>
      ) : null}
      {withoutAccounts.length > 0 ? (
        <ItemList
          columns={1}
          aria-label={search === "" ? undefined : "Search results"}
        >
          <AnimatePresence initial={false}>
            {withoutAccounts.map((app) => (
              <ConnectAppRow key={app.slug} app={app} returnTo={returnTo} />
            ))}
          </AnimatePresence>
        </ItemList>
      ) : null}
      <Button
        render={<Link href="/connections" />}
        variant="ghost"
        size="sm"
        iconEnd={<IconChevronRight />}
        // The label lines up with the lists' edge, not the button's padding.
        className="-ml-2.5 self-start"
      >
        Browse all apps
      </Button>
      {removing === null ? null : (
        <RemoveAccountDialog
          account={removing.account}
          open={removeOpen}
          onOpenChange={setRemoveOpen}
          finalFocus={afterRemove}
        />
      )}
    </div>
  );
}
