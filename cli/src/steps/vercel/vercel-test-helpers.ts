import { expect } from "vitest";
import { SetupError } from "../../errors.ts";

export const team = (overrides: object = {}) => ({
  id: "team_1",
  slug: "octo",
  billing: { plan: "pro" },
  ...overrides,
});

export async function failure(promise: Promise<unknown>): Promise<SetupError> {
  const error = await promise.then(
    () => undefined,
    (caught: Error) => caught,
  );
  expect(error).toBeInstanceOf(SetupError);
  if (!(error instanceof SetupError)) return Promise.reject(error);
  return error;
}
