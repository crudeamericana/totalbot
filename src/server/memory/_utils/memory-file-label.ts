const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const dailyNotePattern = /^memory\/\d{4}-(\d{2})-(\d{2})\.md$/;

/** The name the Memory panel shows for a file: `memory/2026-12-17.md` is "Dec 17 notes", anything else its file name. */
export const memoryFileLabel = (path: string): string => {
  const match = dailyNotePattern.exec(path);
  const monthName = monthNames[Number(match?.[1]) - 1];
  if (match && monthName) {
    return `${monthName} ${Number(match[2])} notes`;
  }
  return path.split("/").at(-1) ?? path;
};
