import "server-only";

const separators = ["\n\n", "\n", " "];

/** Splits text into parts of at most `limit` characters, at a paragraph, then a line, then a word; cuts only a word longer than `limit`. */
export const splitMessage = (text: string, limit: number): string[] => {
  const parts: string[] = [];
  const rest = { text: text.trim() };
  while (rest.text.length > limit) {
    const window = rest.text.slice(0, limit + 1);
    const cut = separators
      .map((separator) => window.lastIndexOf(separator))
      .find((index) => index > 0);
    const end = cut ?? limit;
    parts.push(rest.text.slice(0, end).trim());
    rest.text = rest.text.slice(end).trim();
  }
  if (rest.text.length > 0) parts.push(rest.text);
  return parts;
};
