import { z } from "zod";

// Better Auth's defaults (minPasswordLength 8, maxPasswordLength 128), checked here first so the form answers without a round trip.
export const minPasswordLength = 8;
const maxPasswordLength = 128;

export const signInFormInput = z
  .object({
    mode: z.enum(["signIn", "createAccount"]),
    name: z
      .string()
      .trim()
      .max(100, { error: "Keep your name under 100 characters." }),
    setupCode: z.string().optional(),
    email: z.email({ error: "Enter an email address, like ada@example.com." }),
    password: z
      .string()
      .min(1, { error: "Enter your password." })
      .max(maxPasswordLength, {
        error: `Use at most ${maxPasswordLength} characters.`,
      }),
  })
  .superRefine((values, context) => {
    if (values.mode === "signIn") return;
    if (!values.setupCode || !/^[A-Za-z0-9_-]{32,128}$/.test(values.setupCode)) {
      context.addIssue({
        code: "custom",
        path: ["setupCode"],
        message: "Enter the private setup code from your ZipBot installer.",
      });
    }
    if (values.name.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["name"],
        message: "Enter your name.",
      });
    }
    if (values.password.length < minPasswordLength) {
      context.addIssue({
        code: "custom",
        path: ["password"],
        message: `Use at least ${minPasswordLength} characters.`,
      });
    }
  });
