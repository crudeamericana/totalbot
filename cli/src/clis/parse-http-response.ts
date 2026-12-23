export type HttpResponse = { status: number; headers: Headers; body: Buffer };

const statusLine = /^HTTP(?:\/[\d.]+)? (\d{3})/;

/** Splits the `-i` output of `gh api` and `vercel api` (status line, headers, blank line, body); undefined when it has no status line. */
export function parseHttpResponse(output: Buffer): HttpResponse | undefined {
  const lineEnd = output.indexOf("\n");
  const first = output.subarray(0, lineEnd === -1 ? output.length : lineEnd);
  const match = statusLine.exec(first.toString().trim());
  if (match?.[1] === undefined) return undefined;
  const crlf = output.indexOf("\r\n\r\n");
  const lf = output.indexOf("\n\n");
  const split =
    crlf !== -1 && (lf === -1 || crlf < lf)
      ? { at: crlf, length: 4 }
      : lf !== -1
        ? { at: lf, length: 2 }
        : { at: output.length, length: 0 };
  const headers = new Headers();
  for (const line of output
    .subarray(lineEnd + 1, split.at)
    .toString()
    .split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon > 0)
      headers.append(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
  }
  return {
    status: Number(match[1]),
    headers,
    body: output.subarray(split.at + split.length),
  };
}
