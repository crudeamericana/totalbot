import "server-only";
import type { ResumableStreams } from "~/server/clients/resumable-streams";

/** In-memory resumable streams: each new stream is read to the end, and a resume replays what arrived so far. */
export const createFakeResumableStreams = () => {
  const chunksById = new Map<string, string[]>();
  const streams: ResumableStreams = {
    createNewResumableStream: async (streamId, makeStream) => {
      const chunks: string[] = [];
      chunksById.set(streamId, chunks);
      const reader = makeStream().getReader();
      const drain = async (): Promise<void> => {
        const { done, value } = await reader.read();
        if (done) return;
        chunks.push(value);
        return drain();
      };
      // Like the real one: registered at once, read in the background.
      void drain();
      return null;
    },
    resumeExistingStream: async (streamId) => {
      const chunks = chunksById.get(streamId);
      if (chunks === undefined) return undefined;
      return new ReadableStream<string>({
        start(controller) {
          chunks.forEach((chunk) => controller.enqueue(chunk));
          controller.close();
        },
      });
    },
  };
  return { streams, chunksById };
};
