"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import type { z } from "zod";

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
import {
  Field,
  FieldError,
  FieldLabel,
} from "~/design-system/components/field";
import { Input } from "~/design-system/components/input";
import { addPhoneInput } from "~/server/api/routers/channels/add-phone.schema";
import { useTRPC } from "~/trpc/react";

type AddPhoneFormValues = z.input<typeof addPhoneInput>;

/** iMessage: the person adds their number and gets the shared line their bot answers on. */
export function ImessageCard({
  connected,
}: {
  connected: { label: string; detail: string } | null;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const form = useForm<AddPhoneFormValues>({
    resolver: zodResolver(addPhoneInput),
    defaultValues: { phone: "" },
  });
  const addPhone = useMutation(
    trpc.channels.addPhone.mutationOptions({
      onSuccess: async () => {
        form.reset({ phone: "" });
        await queryClient.invalidateQueries(trpc.channels.list.queryFilter());
      },
      onError: showFailure,
    }),
  );
  const phoneError = form.formState.errors.phone?.message;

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
        <CardTitle>iMessage</CardTitle>
        <CardDescription>
          Text your bot from your phone, like any other contact.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {connected === null ? (
          <form
            noValidate
            className="flex flex-col items-start gap-3"
            onSubmit={form.handleSubmit((values) => addPhone.mutate(values))}
          >
            <Field invalid={phoneError !== undefined} className="w-full">
              <FieldLabel>Your phone number</FieldLabel>
              <Input
                type="tel"
                autoComplete="tel"
                placeholder="+14155550123"
                {...form.register("phone")}
              />
              {phoneError ? <FieldError match>{phoneError}</FieldError> : null}
            </Field>
            <Button type="submit" loading={addPhone.isPending}>
              Add my number
            </Button>
          </form>
        ) : (
          <ConnectedChannel
            channel="imessage"
            name="iMessage"
            label={connected.label}
            detail={connected.detail}
          />
        )}
      </CardContent>
    </Card>
  );
}
