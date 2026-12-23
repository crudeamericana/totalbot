"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { AvatarPicker } from "~/app/(app)/_components/avatar-picker";
import { botMoods } from "~/app/(app)/_utils/bot-moods";
import { reactionMilliseconds } from "~/app/(app)/bots/[botId]/_utils/reply-reaction";
import { BotAvatar } from "~/app/_components/mascot/bot-avatar";
import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { Button } from "~/design-system/components/button";
import {
  Field,
  FieldError,
  FieldLabel,
} from "~/design-system/components/field";
import { Input } from "~/design-system/components/input";
import { createBotInput } from "~/server/api/routers/bots/create.schema";
import { useTRPC } from "~/trpc/react";

type CreateBotValues = z.input<typeof createBotInput>;

const defaultValues: CreateBotValues = {
  name: "",
  palette: "teal",
  shape: "ghost",
};

/**
 * Where a person makes a bot: its name, shape and color, shown on the bot itself as they choose.
 * On success it opens the new bot's chat; `onCreated` lets a dialog close itself first.
 */
export function CreateBotForm({
  cancel,
  onCreated,
}: {
  /** A cancel control beside Create, where the form can be dismissed. */
  cancel?: ReactNode;
  onCreated?: () => void;
}) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const form = useForm<CreateBotValues>({
    resolver: zodResolver(createBotInput),
    defaultValues,
  });
  const createBot = useMutation(
    trpc.bots.create.mutationOptions({
      onSuccess: async (bot) => {
        onCreated?.();
        // The new bot arrives at its first milestone. Going there first, without waiting for
        // the list to refresh, puts that celebration on screen as soon as it can be.
        botMoods.arrive(bot.id, reactionMilliseconds.milestone);
        router.push(`/bots/${bot.id}`);
        await queryClient.invalidateQueries(trpc.bots.list.queryFilter());
      },
      // A taken name is about what was typed, so it shows on the field.
      onError: (error) => {
        if (error.data?.code !== "CONFLICT") return showFailure(error);
        form.setError("name", { message: error.data.userMessage });
      },
    }),
  );
  const palette = useWatch({ control: form.control, name: "palette" });
  const shape = useWatch({ control: form.control, name: "shape" });
  const nameError = form.formState.errors.name;

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={form.handleSubmit((values) => {
        if (!createBot.isPending) createBot.mutate(values);
      })}
    >
      <div className="flex justify-center py-2">
        <BotAvatar palette={palette} shape={shape} state="idle" size={120} />
      </div>
      <Field invalid={nameError !== undefined}>
        <FieldLabel>Name</FieldLabel>
        <Input
          autoComplete="off"
          placeholder="Name your bot"
          {...form.register("name")}
        />
        {nameError?.message ? (
          <FieldError match>{nameError.message}</FieldError>
        ) : null}
      </Field>
      <div className="flex flex-col gap-2">
        <span className="text-label text-ink">Avatar</span>
        <div className="rounded-bubble border border-line bg-surface p-3">
          <AvatarPicker
            palette={palette}
            shape={shape}
            onPalette={(next) =>
              form.setValue("palette", next, { shouldDirty: true })
            }
            onShape={(next) =>
              form.setValue("shape", next, { shouldDirty: true })
            }
          />
        </div>
      </div>
      <div className="flex gap-2">
        {cancel}
        <Button
          type="submit"
          variant="primary"
          className="flex-1"
          loading={createBot.isPending}
        >
          Create
        </Button>
      </div>
    </form>
  );
}
