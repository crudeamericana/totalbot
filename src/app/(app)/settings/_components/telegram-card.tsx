"use client";

import { useMutation } from "@tanstack/react-query";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { ConnectedChannel } from "~/app/(app)/settings/_components/connected-channel";
import { Badge } from "~/design-system/components/badge";
import { Button } from "~/design-system/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/design-system/components/card";
import { IconExternalLink } from "~/design-system/icons";
import { useTRPC } from "~/trpc/react";

/**
 * Telegram: Open in Telegram fetches a fresh link and opens the bot, which links the account when the person taps Start.
 * The link's code is shown too, for sending to the bot by hand if Telegram drops it from the link.
 */
export function TelegramCard({
  connected,
}: {
  connected: { label: string; detail: string } | null;
}) {
  const trpc = useTRPC();
  const showFailure = useShowFailure();
  const telegramLink = useMutation(
    trpc.channels.telegramLink.mutationOptions({ onError: showFailure }),
  );

  const openInTelegram = () => {
    // Opened before the request, while the click still counts, so the browser doesn't block it as a popup.
    const tab = window.open("", "_blank");
    if (tab !== null) tab.opener = null;
    telegramLink.mutate(undefined, {
      onSuccess: ({ url }) => {
        if (tab === null) window.location.assign(url);
        else tab.location.href = url;
      },
      onError: () => tab?.close(),
    });
  };

  return (
    <Card>
      <CardHeader
        action={
          connected === null ? null : (
            <Badge tone="positive" dot>
              Connected
            </Badge>
          )
        }
      >
        <CardTitle>Telegram</CardTitle>
        <CardDescription>
          Message your bot in Telegram. Open it there and tap Start.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {connected === null ? (
          <div className="flex flex-col items-start gap-3">
            <Button
              iconEnd={<IconExternalLink />}
              loading={telegramLink.isPending}
              onClick={openInTelegram}
            >
              Open in Telegram
            </Button>
            {telegramLink.data === undefined ? null : (
              <p className="text-label text-pretty text-ink-secondary">
                If Telegram doesn&apos;t connect, send the bot this code:{" "}
                <span data-redact className="font-mono text-ink">
                  {telegramLink.data.code}
                </span>
              </p>
            )}
          </div>
        ) : (
          <ConnectedChannel
            channel="telegram"
            name="Telegram"
            label={connected.label}
            detail={connected.detail}
          />
        )}
      </CardContent>
    </Card>
  );
}
