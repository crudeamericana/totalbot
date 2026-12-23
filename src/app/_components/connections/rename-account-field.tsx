"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { Field, FieldError } from "~/design-system/components/field";
import { Input } from "~/design-system/components/input";
import { renameInput } from "~/server/api/routers/connections/rename.schema";
import { useTRPC } from "~/trpc/react";

type RenameFormValues = z.input<typeof renameInput>;

/** The account's name as a field in its row: Enter saves, Escape cancels, and either ends with `onDone`. */
export function RenameAccountField({
  account,
  onDone,
}: {
  account: { id: string; label: string; alias?: string };
  onDone: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const form = useForm<RenameFormValues>({
    resolver: zodResolver(renameInput),
    defaultValues: { accountId: account.id, alias: account.alias ?? "" },
  });
  const rename = useMutation(
    trpc.connections.rename.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries(
          trpc.connections.listAccounts.queryFilter(),
        );
        onDone();
      },
      // A taken name is about the field, so it shows under it; anything else is a toast.
      onError: (error) => {
        if (error.data?.code !== "CONFLICT") return showFailure(error);
        form.setError("alias", { message: error.data.userMessage });
      },
    }),
  );
  const aliasError = form.formState.errors.alias?.message;

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) => {
        if (!rename.isPending) rename.mutate(values);
      })}
    >
      <Field invalid={aliasError !== undefined}>
        <Input
          aria-label={`Rename ${account.label}`}
          autoComplete="off"
          autoFocus
          placeholder={account.label}
          // Read-only, not disabled, so focus stays in the field for a taken name.
          readOnly={rename.isPending}
          onKeyDown={(event) => {
            if (event.key === "Escape") onDone();
          }}
          {...form.register("alias")}
        />
        {aliasError ? <FieldError match>{aliasError}</FieldError> : null}
      </Field>
    </form>
  );
}
