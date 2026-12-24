import { describe, expect, it } from "vitest";
import { readComputerBody } from "./body";
const req = (
  body: BodyInit,
  headers: Record<string, string> = { "Content-Type": "application/json" },
) =>
  new Request("http://localhost", {
    method: "POST",
    body,
    headers,
    duplex: "half",
  } as RequestInit);
describe("bounded computer request decoding", () => {
  it("rejects declared oversized body before reading", async () => {
    expect(
      await readComputerBody(
        req("{}", {
          "Content-Type": "application/json",
          "Content-Length": "999999999",
        }),
      ),
    ).toMatchObject({ status: 413 });
  });
  it("rejects streamed oversized body and cancels consumption", async () => {
    let reads = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        reads++;
        c.enqueue(new Uint8Array(32768));
      },
    });
    expect(await readComputerBody(req(stream))).toMatchObject({ status: 413 });
    expect(reads).toBeLessThanOrEqual(4);
  });
  it("requires exact JSON and rejects invalid UTF-8", async () => {
    expect(
      await readComputerBody(
        req("{}", { "Content-Type": "application/jsonp" }),
      ),
    ).toMatchObject({ status: 415 });
    expect(await readComputerBody(req(new Uint8Array([0xff])))).toMatchObject({
      status: 400,
    });
    expect(await readComputerBody(req('{"action":"list"}'))).toEqual({
      data: { action: "list" },
    });
  });
});
