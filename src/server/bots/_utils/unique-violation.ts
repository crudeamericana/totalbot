import "server-only";
import { z } from "zod";
import { Prisma } from "~/generated/prisma/client";

// node-postgres (`@prisma/adapter-pg`) names the violated index; PGlite lists its columns, quoted.
const uniqueViolationMeta = z.object({
  driverAdapterError: z.object({
    cause: z.object({
      constraint: z
        .object({
          index: z.string().optional(),
          fields: z.array(z.string()).optional(),
        })
        .optional(),
    }),
  }),
});

/** What a Prisma P2002 says it violated: the index name and/or its columns; null for any other error. */
export const uniqueViolation = (error: Error) => {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return null;
  }
  const meta = uniqueViolationMeta.safeParse(error.meta);
  if (!meta.success) return null;
  const constraint = meta.data.driverAdapterError.cause.constraint;
  return {
    index: constraint?.index,
    columns: (constraint?.fields ?? []).map((column) =>
      column.replaceAll('"', ""),
    ),
  };
};
