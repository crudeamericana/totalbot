const list = new Intl.ListFormat("en-US", {
  style: "long",
  type: "conjunction",
});

/** "To Telegram and Slack: Summarize each new email": where the output goes, if outside the thread, then what the trigger does. */
export const triggerDescription = (trigger: {
  instructions: string;
  channelNames: string[];
}) =>
  trigger.channelNames.length === 0
    ? trigger.instructions
    : `To ${list.format(trigger.channelNames)}: ${trigger.instructions}`;
