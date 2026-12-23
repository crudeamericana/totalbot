"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { useShowFailure } from "~/app/_hooks/use-show-failure";
import { Alert } from "~/design-system/components/alert";
import { Button } from "~/design-system/components/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/design-system/components/dialog";
import {
  Field,
  FieldError,
  FieldLabel,
} from "~/design-system/components/field";
import { Input } from "~/design-system/components/input";
import { Radio, RadioGroup } from "~/design-system/components/radio-group";
import { IconPlus } from "~/design-system/icons";
import { addCustomMcpInput } from "~/server/api/routers/connections/add-custom-mcp.schema";
import { useTRPC } from "~/trpc/react";

type AddMcpServerFormValues = z.input<typeof addCustomMcpInput>;
type SignIn = AddMcpServerFormValues["auth"];

const defaultValues: AddMcpServerFormValues = {
  name: "",
  url: "",
  auth: "none",
};

const signInOptions = [
  { value: "none", label: "None" },
  { value: "api_key", label: "API key" },
  { value: "oauth", label: "OAuth" },
] as const satisfies readonly { value: SignIn; label: string }[];

// An empty optional field means "not given", which the schema reads as undefined, not "".
const emptyAsUndefined = (value: string) => (value === "" ? undefined : value);

/**
 * The Add MCP server dialog: a name, the server's URL and how it signs in, then
 * `connections.addCustomMcp`. A server with sign-in finishes on Composio's page.
 */
export function AddMcpServerDialog() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const showFailure = useShowFailure();
  const [open, setOpen] = useState(false);
  const form = useForm<AddMcpServerFormValues>({
    resolver: zodResolver(addCustomMcpInput),
    defaultValues,
  });
  const addServer = useMutation(
    trpc.connections.addCustomMcp.mutationOptions({
      onSuccess: async ({ redirectUrl }) => {
        if (redirectUrl !== undefined) {
          window.location.assign(redirectUrl);
          return;
        }
        setOpen(false);
        form.reset(defaultValues);
        await queryClient.invalidateQueries(
          trpc.connections.listAccounts.queryFilter(),
        );
      },
      // Composio refusing the server is about what was typed, so it shows in the form.
      onError: (error) => {
        if (error.data?.code !== "BAD_REQUEST") return showFailure(error);
        form.setError("root.server", { message: error.data.userMessage });
      },
    }),
  );
  // Still pending after success, while the browser leaves for Composio.
  const leaving =
    addServer.isPending ||
    (addServer.isSuccess && addServer.data.redirectUrl !== undefined);
  const { errors } = form.formState;
  const auth = useWatch({ control: form.control, name: "auth" });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Every close starts the next opening fresh, without a past rejection or its values.
        if (!next) form.reset(defaultValues);
      }}
    >
      <DialogTrigger render={<Button iconStart={<IconPlus />} />}>
        Add MCP server
      </DialogTrigger>
      <DialogContent size="sm" className="text-start">
        <form
          noValidate
          onSubmit={form.handleSubmit((values) => {
            if (!leaving) addServer.mutate(values);
          })}
        >
          <DialogHeader>
            <DialogTitle>Add MCP server</DialogTitle>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <Field invalid={errors.name !== undefined}>
              <FieldLabel>Name</FieldLabel>
              <Input autoComplete="off" {...form.register("name")} />
              {errors.name?.message ? (
                <FieldError match>{errors.name.message}</FieldError>
              ) : null}
            </Field>
            <Field invalid={errors.url !== undefined}>
              <FieldLabel>URL</FieldLabel>
              <Input
                type="url"
                autoComplete="off"
                placeholder="https://"
                {...form.register("url")}
              />
              {errors.url?.message ? (
                <FieldError match>{errors.url.message}</FieldError>
              ) : null}
            </Field>
            <Field>
              <FieldLabel>Sign-in</FieldLabel>
              <Controller
                control={form.control}
                name="auth"
                render={({ field }) => (
                  <RadioGroup<SignIn>
                    orientation="horizontal"
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    {signInOptions.map((option) => (
                      <Radio
                        key={option.value}
                        value={option.value}
                        label={option.label}
                      />
                    ))}
                  </RadioGroup>
                )}
              />
            </Field>
            {auth === "oauth" ? (
              <Field invalid={errors.discoveryUrl !== undefined}>
                <FieldLabel optional>Discovery URL</FieldLabel>
                <Input
                  type="url"
                  autoComplete="off"
                  placeholder="https://"
                  {...form.register("discoveryUrl", {
                    setValueAs: emptyAsUndefined,
                    shouldUnregister: true,
                  })}
                />
                {errors.discoveryUrl?.message ? (
                  <FieldError match>{errors.discoveryUrl.message}</FieldError>
                ) : null}
              </Field>
            ) : null}
            {errors.root?.server?.message ? (
              <Alert tone="critical">{errors.root.server.message}</Alert>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose render={<Button />}>Cancel</DialogClose>
            <Button type="submit" variant="primary" loading={leaving}>
              Add server
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
