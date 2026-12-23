import { expect, it } from "vitest";
import { parseHttpResponse } from "./parse-http-response.ts";

it("reads gh's status line, headers and body, with CRLF line ends", () => {
  const parsed = parseHttpResponse(
    Buffer.from(
      'HTTP/2.0 200 OK\r\nX-Oauth-Scopes: repo, workflow\r\n\r\n{"login":"octo"}',
    ),
  );
  expect(parsed?.status).toBe(200);
  expect(parsed?.headers.get("x-oauth-scopes")).toBe("repo, workflow");
  expect(parsed?.body.toString()).toBe('{"login":"octo"}');
});

it("reads the Vercel CLI's form, with LF line ends and no HTTP version", () => {
  const parsed = parseHttpResponse(
    Buffer.from(
      'HTTP 404 Not Found\ncontent-type: application/json\n\n{"error":{}}',
    ),
  );
  expect(parsed?.status).toBe(404);
  expect(parsed?.body.toString()).toBe('{"error":{}}');
});

it("keeps a binary body byte for byte", () => {
  const bytes = Buffer.from([0x1f, 0x8b, 0x0d, 0x0a, 0x0d, 0x0a, 0xff]);
  const parsed = parseHttpResponse(
    Buffer.concat([Buffer.from("HTTP/2.0 200 OK\r\n\r\n"), bytes]),
  );
  expect(parsed?.body.equals(bytes)).toBe(true);
});

it("is undefined for output without a status line", () => {
  expect(
    parseHttpResponse(Buffer.from("gh: To get started, run gh auth login")),
  ).toBeUndefined();
});
