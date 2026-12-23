export function normalizePath(filename: string): string {
  return filename.replaceAll("\\", "/");
}

export function baseName(filename: string): string {
  return normalizePath(filename).split("/").at(-1) ?? "";
}

export function isTestFile(filename: string): boolean {
  return /\.test\.tsx?$/.test(baseName(filename));
}

export function isConfigFile(filename: string): boolean {
  return /\.config\.(?:ts|mts|js|mjs|cjs)$/.test(baseName(filename));
}

export function isInSrcFolder(filename: string, folder: string): boolean {
  return normalizePath(filename).includes(`/src/${folder}/`);
}

export function isTopLevel(node: {
  parent?: { type: string; parent?: { type: string } | null } | null;
}): boolean {
  const parent = node.parent;
  if (!parent) return false;
  if (parent.type === "Program") return true;
  const isExport =
    parent.type === "ExportNamedDeclaration" ||
    parent.type === "ExportDefaultDeclaration";
  return isExport && parent.parent?.type === "Program";
}

/** The path below the last `/src/` segment, e.g. `server/api/routers/bots/create.ts`. */
export function srcRelativePath(filename: string): string | undefined {
  const normalized = normalizePath(filename);
  const index = normalized.lastIndexOf("/src/");
  return index === -1 ? undefined : normalized.slice(index + "/src/".length);
}

export function isInCliSource(filename: string): boolean {
  return normalizePath(filename).includes("/cli/src/");
}
