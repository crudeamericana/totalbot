const list = new Intl.ListFormat("en-US", {
  style: "long",
  type: "conjunction",
});

/** "Weekdays at 8:00, to Telegram": the schedule, then where the output goes, if anywhere outside the thread. */
export const routineDescription = (routine: {
  schedule: string;
  channelNames: string[];
}) =>
  routine.channelNames.length === 0
    ? routine.schedule
    : `${routine.schedule}, to ${list.format(routine.channelNames)}`;
