import "server-only";
import { toTRPCError } from "~/server/errors";

/** The human sentence for any failure: a BotstackError's own, else a generic one (and the cause is logged). */
export const userMessageOf = (error: unknown) => toTRPCError(error).message;
