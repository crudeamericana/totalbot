"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { signInFormInput } from "~/app/_components/sign-in-form.schema";
import { signInFailureMessage } from "~/app/_utils/sign-in-failure-message";
import { Alert } from "~/design-system/components/alert";
import { Button } from "~/design-system/components/button";
import { Card, CardContent } from "~/design-system/components/card";
import {
  Field,
  FieldError,
  FieldLabel,
} from "~/design-system/components/field";
import { Input } from "~/design-system/components/input";
import { authClient } from "~/server/better-auth/client";

type SignInFormValues = z.input<typeof signInFormInput>;

const defaultValues: SignInFormValues = {
  mode: "signIn",
  name: "",
  email: "",
  password: "",
  setupCode: "",
};

/** Email and password sign-in, with a switch to create an account; success reloads the page signed in. */
export function SignInForm({
  freeStarter = false,
}: { freeStarter?: boolean } = {}) {
  const router = useRouter();
  const form = useForm({
    resolver: zodResolver(signInFormInput),
    defaultValues,
  });
  const mode = useWatch({ control: form.control, name: "mode" });
  const creatingAccount = mode === "createAccount";
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    const { error } =
      values.mode === "createAccount"
        ? await authClient.signUp.email(
            {
              name: values.name,
              email: values.email,
              password: values.password,
            },
            { headers: { "x-zipbot-signup-code": values.setupCode ?? "" } },
          )
        : await authClient.signIn.email({
            email: values.email,
            password: values.password,
          });
    if (error) {
      form.setError("root", { message: signInFailureMessage(error) });
      return;
    }
    router.refresh();
  });

  const switchMode = () => {
    form.clearErrors();
    form.setValue("setupCode", "");
    form.setValue("mode", creatingAccount ? "signIn" : "createAccount");
  };

  return (
    <Card>
      <CardContent>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          {creatingAccount ? (
            <Field invalid={errors.name !== undefined}>
              <FieldLabel>Name</FieldLabel>
              <Input autoComplete="name" {...form.register("name")} />
              {errors.name?.message ? (
                <FieldError match>{errors.name.message}</FieldError>
              ) : null}
            </Field>
          ) : null}
          <Field invalid={errors.email !== undefined}>
            <FieldLabel>Email</FieldLabel>
            <Input
              type="email"
              autoComplete="email"
              placeholder="ada@example.com"
              {...form.register("email")}
            />
            {errors.email?.message ? (
              <FieldError match>{errors.email.message}</FieldError>
            ) : null}
          </Field>
          <Field invalid={errors.password !== undefined}>
            <FieldLabel>Password</FieldLabel>
            <Input
              type="password"
              autoComplete={
                creatingAccount ? "new-password" : "current-password"
              }
              {...form.register("password")}
            />
            {errors.password?.message ? (
              <FieldError match>{errors.password.message}</FieldError>
            ) : null}
          </Field>
          {creatingAccount ? (
            <Field invalid={errors.setupCode !== undefined}>
              <FieldLabel>Private setup code</FieldLabel>
              <Input
                type="password"
                autoComplete="off"
                spellCheck={false}
                {...form.register("setupCode")}
              />
              <p className="text-muted-foreground text-sm">
                Find this in your ZipBot installer. You'll only need it to
                create an account.
              </p>
              {errors.setupCode?.message ? (
                <FieldError match>{errors.setupCode.message}</FieldError>
              ) : null}
            </Field>
          ) : null}
          {errors.root?.message ? (
            <Alert tone="critical">{errors.root.message}</Alert>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="submit" variant="primary" loading={isSubmitting}>
              {creatingAccount
                ? freeStarter
                  ? "Create account and connect free AI"
                  : "Create account"
                : "Sign in"}
            </Button>
            <Button type="button" variant="ghost" onClick={switchMode}>
              {creatingAccount
                ? "Have an account? Sign in"
                : "Need an account? Create one"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
