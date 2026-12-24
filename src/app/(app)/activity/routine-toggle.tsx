"use client";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button } from "~/design-system/components/button";
import { useTRPC } from "~/trpc/react";
import { useState } from "react";
export function RoutineToggle({
  id,
  enabled,
  name,
}: {
  id: string;
  enabled: boolean;
  name: string;
}) {
  const trpc = useTRPC(),
    router = useRouter();
  const [error, setError] = useState("");
  const toggle = useMutation(
    trpc.routines.setEnabled.mutationOptions({
      onSuccess: () => {
        setError("");
        router.refresh();
      },
      onError: () =>
        setError("Could not update this routine. Refresh before trying again."),
    }),
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        disabled={toggle.isPending}
        onClick={() => toggle.mutate({ id, enabled: !enabled })}
        aria-label={enabled ? `Pause ${name}` : `Resume ${name}`}
      >
        {toggle.isPending ? "Updating…" : enabled ? "Pause" : "Resume"}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
