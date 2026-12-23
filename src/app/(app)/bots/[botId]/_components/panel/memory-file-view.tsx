"use client";

import { useQuery } from "@tanstack/react-query";

import { MessageMarkdown } from "~/app/(app)/bots/[botId]/_components/chat/message-markdown";
import { Alert } from "~/design-system/components/alert";
import { Button } from "~/design-system/components/button";
import { SkeletonText } from "~/design-system/components/skeleton";
import { useTRPC } from "~/trpc/react";

/** One memory file's text as read-only markdown. */
export function MemoryFileView({
  botId,
  path,
}: {
  botId: string;
  path: string;
}) {
  const trpc = useTRPC();
  const file = useQuery(trpc.memory.read.queryOptions({ botId, path }));

  if (file.isPending) return <SkeletonText lines={4} />;
  if (file.isError) {
    return (
      <Alert
        tone="critical"
        actions={
          <Button size="sm" onClick={() => void file.refetch()}>
            Try again
          </Button>
        }
      >
        {file.error.data?.userMessage ?? "Couldn't load this file."}
      </Alert>
    );
  }
  return <MessageMarkdown text={file.data.text} streaming={false} />;
}
