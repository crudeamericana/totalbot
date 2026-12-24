import { minPasswordLength } from "~/app/_components/sign-in-form.schema";

const emailTakenMessage =
  "There's already an account with that email. Sign in instead.";

// Keyed by Better Auth's error codes, so its own English never reaches the page.
const messages = new Map<string, string>([
  [
    "INVALID_EMAIL_OR_PASSWORD",
    "That email and password don't match. Check them and try again.",
  ],
  ["SIGNUP_CODE_REQUIRED", "Use the private setup code from your ZipBot installer. Ask the owner of this installation if you need help."],
  ["USER_ALREADY_EXISTS", emailTakenMessage],
  ["USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", emailTakenMessage],
  [
    "PASSWORD_TOO_SHORT",
    `That password is too short. Use at least ${minPasswordLength} characters.`,
  ],
  [
    "PASSWORD_TOO_LONG",
    "That password is too long. Use at most 128 characters.",
  ],
  [
    "INVALID_EMAIL",
    "That email address doesn't look right. Check it and try again.",
  ],
]);

const tooManyAttemptsMessage =
  "Too many attempts. Wait a minute, then try again.";
const fallbackMessage = "We couldn't sign you in. Try again in a moment.";

/** Human copy for a failed Better Auth sign-in or sign-up. */
export const signInFailureMessage = (failure: {
  code?: string;
  status: number;
}) => {
  const known =
    failure.code === undefined ? undefined : messages.get(failure.code);
  return (
    known ?? (failure.status === 429 ? tooManyAttemptsMessage : fallbackMessage)
  );
};
