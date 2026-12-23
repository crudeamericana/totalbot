import { describe, expect, it } from "vitest";

import { signInFailureMessage } from "~/app/_utils/sign-in-failure-message";

describe("signInFailureMessage", () => {
  it("names a wrong password without saying which half was wrong", () => {
    expect(
      signInFailureMessage({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }),
    ).toBe("That email and password don't match. Check them and try again.");
  });

  it("points a taken email to sign-in", () => {
    expect(
      signInFailureMessage({
        code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
        status: 422,
      }),
    ).toBe("There's already an account with that email. Sign in instead.");
  });

  it("gives the minimum length for a short password", () => {
    expect(
      signInFailureMessage({ code: "PASSWORD_TOO_SHORT", status: 400 }),
    ).toBe("That password is too short. Use at least 8 characters.");
  });

  it("asks a rate-limited caller to wait", () => {
    expect(signInFailureMessage({ status: 429 })).toBe(
      "Too many attempts. Wait a minute, then try again.",
    );
  });

  it("never echoes an unknown code or the provider's text", () => {
    expect(signInFailureMessage({ code: "toString", status: 500 })).toBe(
      "We couldn't sign you in. Try again in a moment.",
    );
  });
});
