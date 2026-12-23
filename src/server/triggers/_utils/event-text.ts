import "server-only";
const maxEventCharacters = 8000;
const cutLine = "(cut: the event was longer)";

const stringify = (payload: Record<string, unknown> | undefined) => {
  try {
    // \u0060 keeps the JSON valid while a payload cannot close the fence the text sits in.
    return JSON.stringify(payload ?? {}, null, 2).replaceAll("`", "\\u0060");
  } catch {
    return "{}";
  }
};

/** The event as text for the bot; never throws, whatever the payload holds. */
export const eventText = (payload: Record<string, unknown> | undefined) => {
  const text = stringify(payload);
  if (text.length <= maxEventCharacters) return text;
  return `${text.slice(0, maxEventCharacters)}\n${cutLine}`;
};
