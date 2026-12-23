"use client";

import type { TRPCClientErrorLike } from "@trpc/client";
import { useRouter } from "next/navigation";

import { offlineMessage } from "~/app/_utils/offline-message";
import { toast } from "~/design-system/lib/toast";
import type { AppRouter } from "~/server/api/root";

/** Shows a failed call's userMessage in a toast; a lost session reloads the page, which then asks to sign in. */
export const useShowFailure = () => {
  const router = useRouter();
  return (error: TRPCClientErrorLike<AppRouter>) => {
    toast.error(error.data?.userMessage ?? offlineMessage);
    if (error.data?.code === "UNAUTHORIZED") router.refresh();
  };
};
