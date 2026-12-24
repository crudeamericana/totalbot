import { describe, expect, it } from "vitest";

import { signInFormInput } from "~/app/_components/sign-in-form.schema";

const issuesOf = (input: Record<string, string>) => {
  const result = signInFormInput.safeParse(input);
  return result.success
    ? []
    : result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
};

describe("signInFormInput", () => {
  it("accepts a sign-in without a name", () => {
    expect(
      issuesOf({
        mode: "signIn",
        name: "",
        email: "ada@example.com",
        password: "x",
      }),
    ).toEqual([]);
  });

  it("asks for an email address and a password", () => {
    expect(
      issuesOf({ mode: "signIn", name: "", email: "ada", password: "" }),
    ).toEqual([
      {
        path: "email",
        message: "Enter an email address, like ada@example.com.",
      },
      { path: "password", message: "Enter your password." },
    ]);
  });

  it("asks a new account for a name and an 8-character password", () => {
    expect(
      issuesOf({
        mode: "createAccount",
        name: "  ",
        email: "ada@example.com",
        password: "short",
      }),
    ).toEqual([
      { path: "setupCode", message: "Enter the private setup code from your ZipBot installer." },
      { path: "name", message: "Enter your name." },
      { path: "password", message: "Use at least 8 characters." },
    ]);
  });

  it("accepts a new account with a name and a long enough password", () => {
    expect(
      issuesOf({
        mode: "createAccount",
        name: "Ada",
        email: "ada@example.com",
        password: "a-long-enough-password",
        setupCode: "fixture".padEnd(43,"x"),
      }),
    ).toEqual([]);
  });
});
