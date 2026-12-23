"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { ConnectedChannel } from "~/app/(app)/settings/_components/connected-channel";
import { SlackLinkLine } from "~/app/(app)/settings/_components/slack-link-line";
import { Badge } from "~/design-system/components/badge";
import { Button } from "~/design-system/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/design-system/components/card";
import { toast } from "~/design-system/lib/toast";
import { useTRPC } from "~/trpc/react";

/**
 * Slack: Connect Slack sends the person to Composio, and their return to `/settings?slack=done` links the connection.
 * Slack can't say who connected, so the link then waits until they post `@<bot> link <code>` in a channel.
 */
export function SlackCard({
  connected,
  pending,
  returnedFromSlack,
}: {
  connected: { label: string; detail: string } | null;
  pending: { botName: string; code: string | null } | undefined;
  returnedFromSlack: boolean;
}) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const finishStarted = useRef(false);
  const connectSlack = useMutation(
    trpc.channels.connectSlack.mutationOptions({
      onSuccess: ({ url }) => window.location.assign(url),
      onError: showFailure,
    }),
  );
  const { mutate: finishSlack, isPending: finishing } = useMutation(
    trpc.channels.finishSlack.mutationOptions({
      onSuccess: async (result) => {
        toast.success(
          result.pending === undefined
            ? "Slack connected."
            : "Almost there: mention the bot in Slack with the code shown here.",
        );
        await queryClient.invalidateQueries(trpc.channels.list.queryFilter());
      },
      onError: showFailure,
    }),
  );

  // Composio's redirect is the only signal that Slack was connected, so this runs once on arrival.
  // The ref stops StrictMode's second effect from linking twice; replace drops the param from history.
  useEffect(() => {
    if (!returnedFromSlack || finishStarted.current) return;
    finishStarted.current = true;
    finishSlack();
    router.replace("/settings");
  }, [returnedFromSlack, finishSlack, router]);

  return (
    <Card>
      <CardHeader
        action={
          connected === null ? null : pending === undefined ? (
            <Badge tone="positive" dot>
              Connected
            </Badge>
          ) : (
            <Badge tone="caution" dot>
              Waiting for code
            </Badge>
          )
        }
      >
        <CardTitle>Slack</CardTitle>
        <CardDescription>
          Mention your bot in a Slack channel and it answers in the thread.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {connected === null ? (
          <Button
            loading={connectSlack.isPending || finishing}
            onClick={() => connectSlack.mutate()}
          >
            Connect Slack
          </Button>
        ) : (
          <div className="flex flex-col gap-3">
            <ConnectedChannel
              channel="slack"
              name="Slack"
              label={connected.label}
              detail={connected.detail}
            />
            {pending === undefined ? null : (
              <SlackLinkLine botName={pending.botName} code={pending.code} />
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
