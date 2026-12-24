import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { auth } from "~/server/better-auth/config";

const testDatabase = await vi.hoisted(async () => {
  const { createTestDb } = await import("~/server/testing/test-db");
  return createTestDb();
});

vi.mock("~/server/db", () => ({ db: testDatabase.db }));
const setup = vi.hoisted(() => ({ code: "fixture-code-".padEnd(43, "x") as string | undefined }));
vi.mock("~/env", async (original) => {
  const module = await original<typeof import("~/env")>();
  return { ...module, env: new Proxy(module.env, {
    get(target, name) {
      return name === "ZIPBOT_SIGNUP_CODE" ? setup.code : Reflect.get(target, name);
    }
  }) };
});

afterEach(async () => {
  setup.code = "fixture-code-".padEnd(43, "x");
  await testDatabase.reset();
});

afterAll(async () => {
  await testDatabase.close();
});

const postAuth = (path: string, body: Record<string, string>, code: string | null = setup.code ?? null) =>
  auth.handler(
    new Request(`http://localhost:3000/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(code ? {"x-zipbot-signup-code": code} : {}) },
      body: JSON.stringify(body),
    }),
  );

const ada = {
  name: "Ada",
  email: "ada@example.com",
  password: "a-long-enough-password",
};

describe("auth", () => {
  it("rejects direct signup without the private code or with a wrong code", async () => {
    for (const code of [null, "wrong".padEnd(43, "x"), "too-short"]) {
      const response = await postAuth("sign-up/email", ada, code);
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({code:"SIGNUP_CODE_REQUIRED"});
    }
    expect(await testDatabase.db.user.count()).toBe(0);
  });
  it("denies all new registrations without configured code but keeps existing sign-in working", async () => {
    expect((await postAuth("sign-up/email",ada)).status).toBe(200);
    setup.code=undefined;
    expect((await postAuth("sign-up/email",{...ada,email:"other@example.com"},"fixture-code-".padEnd(43,"x"))).status).toBe(403);
    expect((await postAuth("sign-in/email",{email:ada.email,password:ada.password},null)).status).toBe(200);
    expect(await testDatabase.db.user.count()).toBe(1);
  });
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
