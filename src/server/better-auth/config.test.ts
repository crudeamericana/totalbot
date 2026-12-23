import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { auth } from "~/server/better-auth/config";

const testDatabase = await vi.hoisted(async () => {
  const { createTestDb } = await import("~/server/testing/test-db");
  return createTestDb();
});

vi.mock("~/server/db", () => ({ db: testDatabase.db }));

afterEach(async () => {
  await testDatabase.reset();
});

afterAll(async () => {
  await testDatabase.close();
});

const postAuth = (path: string, body: Record<string, string>) =>
  auth.handler(
    new Request(`http://localhost:3000/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

const ada = {
  name: "Ada",
  email: "ada@example.com",
  password: "a-long-enough-password",
};

describe("auth", () => {
  it("signs up with email and password and signs the new user in", async () => {
    const response = await postAuth("sign-up/email", ada);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      token: expect.any(String),
      user: { name: "Ada", email: "ada@example.com" },
    });
    expect(response.headers.get("set-cookie")).toContain("session_token");
  });

  it("signs in with the password chosen at sign-up", async () => {
    await postAuth("sign-up/email", ada);

    const response = await postAuth("sign-in/email", {
      email: ada.email,
      password: ada.password,
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      user: { email: "ada@example.com" },
    });
  });

  it("refuses a wrong password", async () => {
    await postAuth("sign-up/email", ada);

    const response = await postAuth("sign-in/email", {
      email: ada.email,
      password: "not-the-password",
    });

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      code: "INVALID_EMAIL_OR_PASSWORD",
    });
  });

  it("refuses a second account with the same email", async () => {
    await postAuth("sign-up/email", ada);

    const response = await postAuth("sign-up/email", ada);

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
    });
  });

  it("refuses a password shorter than 8 characters", async () => {
    const response = await postAuth("sign-up/email", {
      ...ada,
      password: "short",
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      code: "PASSWORD_TOO_SHORT",
    });
  });
});
