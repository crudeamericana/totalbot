import { z } from "zod";
import { SetupError } from "../../errors.ts";

const nodeFileErrorSchema = z.object({
  code: z.string(),
  path: z.string().optional(),
});

const noPermission = {
  why: "You don't have permission to change {path}.",
  fix: "Make sure your user can read and write {root}.",
};

const explanations: Record<string, { why: string; fix: string }> = {
  EACCES: noPermission,
  EPERM: noPermission,
  ENOSPC: { why: "The disk is full.", fix: "Free up some disk space." },
  EBUSY: {
    why: "{path} is open in another program.",
    fix: "Close any editor, terminal or dev server using {root}.",
  },
};

/** Turns a Node file-system error into a SetupError, or returns undefined if `caught` is not one. */
export function fileSystemError(
  rootDir: string,
  caught: Error,
): SetupError | undefined {
  const parsed = nodeFileErrorSchema.safeParse(caught);
  if (!parsed.success) return undefined;
  // prune writes through `<file>.tmp`; name the file the person knows.
  const path = parsed.data.path?.replace(/\.tmp$/, "") ?? rootDir;
  const explanation = explanations[parsed.data.code] ?? {
    why: "A file in {path} couldn't be read or changed.",
    fix: "Check that {root} still exists and you can write to it.",
  };
  const fill = (text: string) =>
    text.replaceAll("{path}", () => path).replaceAll("{root}", () => rootDir);
  return new SetupError({
    step: "prune",
    userMessage: "Couldn't remove the options you didn't pick.",
    why: fill(explanation.why),
    fix: fill(explanation.fix),
    cause: caught,
  });
}
