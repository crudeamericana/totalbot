/**
 * How figures are written, in one place, so the same amount reads the same
 * on every screen. Use these for anything shown in a row, a column, a badge
 * or a summary.
 */

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** "10,000". */
function formatNumber(value: number) {
  return whole.format(value);
}

/**
 * "63 Tools", "1 Account": a count label, in Title Case. For a heading, a
 * badge, a column or a tile. In a sentence, write the noun in lower case.
 */
export function formatCount(value: number, one: string, many = `${one}s`) {
  return `${formatNumber(value)} ${value === 1 ? one : many}`;
}

/** "Just now", "14 min ago", "3 hr ago", "Yesterday", "5 days ago". */
export function formatAgo(minutes: number) {
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${Math.round(minutes)} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}
