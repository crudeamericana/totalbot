import { statSync } from "node:fs";
import { z } from "zod";
import { SetupError, type SetupStep } from "../../../errors.ts";
import { HttpStatusError } from "../../../http/errors.ts";
import { request } from "../../../http/request.ts";
import { copyLocalTemplate } from "./copy-local-template.ts";
import { extractTarball } from "./extract-tarball.ts";

const isDirectory = (path: string) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** Puts the template in `dir`: copies `template` when it is a folder, otherwise fetches it as a git ref of crudeamericana/totalbot. */
export async function fetchTemplate(input: {
  template: string;
  dir: string;
  /** The setup step errors are reported under. */
  step: SetupStep;
}): Promise<void> {
  const { template, dir, step } = input;
  if (isDirectory(template)) {
    copyLocalTemplate(template, dir);
    return;
  }
  const path = `/repos/crudeamericana/totalbot/tarball/${template
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
  const bytes = await request("github", {
    method: "GET",
    path,
    schema: z.instanceof(Uint8Array),
    step,
    responseType: "bytes",
    timeoutMs: 120_000,
  }).catch((caught: unknown) => {
    if (!(caught instanceof HttpStatusError)) throw caught;
    throw new SetupError({
      step,
      userMessage: `Couldn't download Totalbot version ${template}`,
      why:
        caught.status === 404 || caught.status === 401
          ? `GitHub has no ref "${template}", or couldn't be reached with this sign-in.`
          : `GitHub refused the download with status ${caught.status}.`,
      fix: "Check the ref is spelled right, and that `gh auth status` shows a working sign-in.",
      cause: caught,
    });
  });
  await extractTarball(bytes, dir);
}
