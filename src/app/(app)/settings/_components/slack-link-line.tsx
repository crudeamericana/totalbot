"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { Button } from "~/design-system/components/button";
import { CopyButton } from "~/design-system/components/copy-button";
import { useTRPC } from "~/trpc/react";

/**
 * What to type to claim a waiting Slack link, `@<bot> link <code>`, or Get a new code once the code expired. Only the
 * code is copied: a pasted `@name` may stay plain text, so the person picks the bot from Slack's @ list.
 */
export function SlackLinkLine({
  botName,
  code,
}: {
  botName: string;
  code: string | null;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const newCode = useMutation(
    trpc.channels.slackLinkCode.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries(trpc.channels.list.queryFilter()),
      onError: showFailure,
    }),
  );

  if (code === null) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-label text-pretty text-ink-secondary">
          Your code expired.
        </p>
        <Button
          size="sm"
          loading={newCode.isPending}
          onClick={() => newCode.mutate()}
        >
          Get a new code
        </Button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-box border border-line bg-wash py-1.5 pr-1.5 pl-3">
      <code className="min-w-0 flex-1 truncate font-mono text-code text-ink">
        @{botName} link <span data-redact>{code}</span>
      </code>
      <CopyButton value={code} label="Copy the code" />
    </div>
  );
}
