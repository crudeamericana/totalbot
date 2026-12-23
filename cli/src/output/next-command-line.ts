const plainPath = /^[\w./~:@+-]+$/;

export function nextCommandLine(
  next: "resume" | "create",
  dir: string | undefined,
): string {
  const quoted =
    dir === undefined || plainPath.test(dir)
      ? dir
      : `'${dir.replaceAll("'", `'\\''`)}'`;
  const dirArgs = quoted === undefined ? [] : ["--dir", quoted];
  return [
    "npx",
    "create-botstack",
    ...(next === "resume" ? [next, ...dirArgs] : []),
  ].join(" ");
}
