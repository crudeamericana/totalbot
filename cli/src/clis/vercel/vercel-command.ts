import { fileURLToPath } from "node:url";

/** The pinned Vercel CLI, run through the Node that runs this CLI, so it is never missing and never another version. */
export function vercelCommand(): { command: string; prefix: string[] } {
  return {
    command: process.execPath,
    prefix: [fileURLToPath(import.meta.resolve("vercel/dist/vc.js"))],
  };
}
