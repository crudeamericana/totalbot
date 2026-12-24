/** Bound request allocation before JSON decoding (including chunked requests). */
export async function readComputerBody(request: Request) {
  const limit = 65536;
  const length = request.headers.get("Content-Length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit))
    return { error: "Too large", status: 413 } as const;
  if (
    !request.headers
      .get("Content-Type")
      ?.split(";")[0]
      ?.trim()
      .toLowerCase()
      .match(/^application\/json$/)
  )
    return { error: "JSON required", status: 415 } as const;
  const stream = request.body;
  if (!stream) return { error: "Invalid request", status: 400 } as const;
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => undefined);
        return { error: "Too large", status: 413 } as const;
      }
      chunks.push(value);
    }
    return {
      data: JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
      ) as unknown,
    };
  } catch {
    return { error: "Invalid request", status: 400 } as const;
  } finally {
    reader.releaseLock();
  }
}
