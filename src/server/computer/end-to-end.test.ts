import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, copyFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { PrismaClient } from "~/generated/prisma/client";
import { expect, it, vi } from "vitest";
import { createTestDb } from "~/server/testing/test-db";
import { payloadDigest } from "./contract";
const h = vi.hoisted(() => ({ db: undefined as PrismaClient | undefined }));
vi.mock("~/server/db", () => ({
  get db() {
    return h.db;
  },
}));
vi.mock("~/server/better-auth", () => ({
  auth: {
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get("x-test-owner");
        return id ? { user: { id } } : null;
      },
    },
  },
}));
import { POST as owner } from "~/app/api/computer/owner/route";
import { POST as worker } from "~/app/api/computer/worker/route";

it("clean enrollment -> approved chat-compatible job -> real outbound Python worker -> durable artifact status", async () => {
  const db = await createTestDb();
  h.db = db.db;
  const temp = await mkdtemp(join(tmpdir(), "totalbot-e2e-"));
  const privateDir = join(temp, "private"),
    workspace = join(temp, "workspace");
  await mkdir(privateDir, { mode: 0o700 });
  const repo = resolve(process.cwd());
  for (const [src, name] of [
    ["tools/totalbot-spike/worker.py", "worker.py"],
    ["tools/totalbot-spike/next_worker.py", "next_worker.py"],
    ["tools/instabox/bootstrap.py", "bootstrap.py"],
  ] as const)
    await copyFile(join(repo, src), join(privateDir, name));
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const c of req) chunks.push(Buffer.from(c as Buffer));
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") headers.set(k, v);
      }
      const request = new Request("http://" + req.headers.host + req.url, {
        method: "POST",
        headers,
        body: Buffer.concat(chunks).toString("utf8"),
      });
      const handler =
        req.url === "/api/computer/owner"
          ? owner
          : req.url === "/api/computer/worker"
            ? worker
            : null;
      const response = handler
        ? await handler(request)
        : new Response("", { status: 404 });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  try {
    for (const id of ["alpha", "beta"])
      await db.db.user.create({
        data: { id, name: id, email: id + "@example.test" },
      });
    await db.db.bot.create({
      data: {
        id: "bot",
        ownerId: "alpha",
        name: "Test",
        nameKey: "test",
        palette: "blue",
        shape: "star",
      },
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const address = server.address();
    if (!address || typeof address === "string") throw Error("missing address");
    const origin = "http://127.0.0.1:" + address.port;
    const call = (id: string, body: unknown) =>
      fetch(origin + "/api/computer/owner", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-test-owner": id,
          origin,
        },
        body: JSON.stringify(body),
      });
    const provision = await call("alpha", { action: "provision" });
    expect(provision.status).toBe(200);
    const { enrollment } = (await provision.json()) as { enrollment: string };
    const payload = {
      op: "write_file",
      path: "proof.txt",
      text: "approved exact text",
    } as const;
    const created = await call("alpha", {
      action: "create",
      botId: "bot",
      idem: "test-1",
      payload,
      requireApproval: true,
    });
    expect(created.status).toBe(200);
    const { id, state } = (await created.json()) as {
      id: string;
      state: string;
    };
    expect(state).toBe("waiting_approval");
    expect((await call("beta", { action: "status", id })).status).toBe(403);
    expect(
      (
        await call("alpha", {
          action: "approve",
          id,
          expectedHash: payloadDigest(payload),
          approved: true,
        })
      ).status,
    ).toBe(200);
    const done = await new Promise<number | null>((resolveRun, rejectRun) => {
      const child = spawn(
        "python3",
        [
          "-B",
          join(privateDir, "bootstrap.py"),
          "--origin",
          origin,
          "--base",
          privateDir,
          "--workspace",
          workspace,
          "--enroll",
          "--seconds",
          "1",
        ],
        { stdio: ["pipe", "ignore", "ignore"] },
      );
      child.on("error", rejectRun);
      child.on("exit", resolveRun);
      child.stdin.end(enrollment + "\n");
    });
    expect(done).toBe(0);
    expect(await readFile(join(workspace, "proof.txt"), "utf8")).toBe(
      payload.text,
    );
    const status = await call("alpha", { action: "status", id });
    expect(status.status).toBe(200);
    expect(await status.json()).toMatchObject({
      state: "succeeded",
      result: { path: "proof.txt", bytes: payload.text.length },
      events: [
        { state: "waiting_approval" },
        { state: "queued" },
        { state: "leased" },
        { state: "running" },
        { state: "succeeded" },
      ],
    });

    // Exercise all owner button actions at the live HTTP boundary.
    const list = await call("alpha", { action: "list" });
    expect(list.status).toBe(200);
    expect(list.headers.get("cache-control")).toBe("no-store");
    expect(await list.json()).toMatchObject({
      computer: { disabled: false },
      jobs: [{ id, state: "succeeded" }],
    });
    const pending = async (idem: string) => {
      const response = await call("alpha", {
        action: "create",
        botId: "bot",
        idem,
        payload,
        requireApproval: true,
      });
      expect(response.status).toBe(200);
      return ((await response.json()) as { id: string }).id;
    };
    const rejectId = await pending("deny");
    expect(
      await (
        await call("alpha", {
          action: "approve",
          id: rejectId,
          expectedHash: payloadDigest(payload),
          approved: false,
        })
      ).json(),
    ).toEqual({ state: "cancelled" });
    const cancelId = await pending("cancel");
    await call("alpha", {
      action: "approve",
      id: cancelId,
      expectedHash: payloadDigest(payload),
      approved: true,
    });
    expect(
      await (await call("alpha", { action: "cancel", id: cancelId })).json(),
    ).toEqual({ state: "cancelled" });
    expect((await call("alpha", { action: "wake" })).status).toBe(403);
    expect((await call("alpha", { action: "disable" })).status).toBe(200);
    expect((await call("alpha", { action: "reenroll" })).status).toBe(200);
    expect((await call("alpha", { action: "provision" })).status).toBe(403);
    const noSession = await call("", { action: "list" });
    expect(noSession.status).toBe(401);
    const foreign = await fetch(origin + "/api/computer/owner", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-test-owner": "alpha",
        origin: "https://foreign.example.test",
      },
      body: JSON.stringify({ action: "list" }),
    });
    expect(foreign.status).toBe(403);
    const timings: number[] = [];
    for (let i = 0; i < 30; i++) {
      const start = performance.now();
      const response = await call("alpha", { action: "list" });
      expect(response.status).toBe(200);
      await response.json();
      timings.push(performance.now() - start);
    }
    timings.sort((a, b) => a - b);
    console.info(
      "Local route fixture 30 reads: p50",
      timings[14]?.toFixed(1),
      "ms; p95",
      timings[28]?.toFixed(1),
      "ms",
    );
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
    await db.close();
    await rm(temp, { recursive: true, force: true });
  }
}, 60000);
