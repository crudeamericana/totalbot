import "server-only";

type Migration = { name: string; sql: string };

const createIndex =
  /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?:"[^"]+"\.)?"?([A-Za-z0-9_]+)"?/gi;
const dropIndex =
  /DROP\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+EXISTS\s+)?([^;]+);/gi;
const indexName = /^(?:"[^"]+"\.)?"?([A-Za-z0-9_]+)"?$/;

const withoutLineComments = (sql: string) => sql.replaceAll(/--.*$/gm, "");

/**
 * Indexes created in the committed migrations that Prisma does not model (partial, bm25, hand-written)
 * and that a later migration drops without re-creating. `prisma migrate dev` generates exactly that drop.
 */
export const findDroppedHandAppendedIndexes = (input: {
  modeledSql: string;
  migrations: readonly Migration[];
}) => {
  const modeled = new Set(
    Array.from(
      withoutLineComments(input.modeledSql).matchAll(createIndex),
      (match) => match[1],
    ),
  );
  const present = new Set<string>();
  const droppedBy = new Map<string, string>();
  for (const migration of input.migrations) {
    const sql = withoutLineComments(migration.sql);
    const statements = [
      ...Array.from(sql.matchAll(createIndex), (match) => ({
        at: match.index,
        created: [match[1] ?? ""],
        dropped: [],
      })),
      ...Array.from(sql.matchAll(dropIndex), (match) => ({
        at: match.index,
        created: [],
        dropped: (match[1] ?? "")
          .split(",")
          .map(
            (name) =>
              indexName.exec(
                name.trim().replace(/\s+(?:CASCADE|RESTRICT)$/i, ""),
              )?.[1] ?? "",
          ),
      })),
    ].sort((left, right) => left.at - right.at);
    for (const statement of statements) {
      for (const name of statement.created.filter(
        (created) => !modeled.has(created),
      )) {
        present.add(name);
        droppedBy.delete(name);
      }
      for (const name of statement.dropped.filter((dropped) =>
        present.has(dropped),
      )) {
        present.delete(name);
        droppedBy.set(name, migration.name);
      }
    }
  }
  return Array.from(droppedBy, ([index, migration]) => ({ index, migration }));
};
