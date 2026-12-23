import "server-only";

const everyDayPattern = /^0 (\d{1,2}) \* \* \*$/;
const weekdaysPattern = /^0 (\d{1,2}) \* \* 1-5$/;
const weeklyPattern = /^0 (\d{1,2}) \* \* ([0-7])$/;
const everyMinutesPattern = /^\*\/(\d{1,2}) \* \* \* \*$/;

const weekdayPlurals = [
  "Sundays",
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
  "Sundays",
];

export function describeSchedule(cron: string): string {
  const everyDay = everyDayPattern.exec(cron);
  if (everyDay) return `Every day at ${everyDay[1]}:00`;
  const weekdays = weekdaysPattern.exec(cron);
  if (weekdays) return `Weekdays at ${weekdays[1]}:00`;
  const weekly = weeklyPattern.exec(cron);
  const weekdayName = weekdayPlurals[Number(weekly?.[2])];
  if (weekly && weekdayName) return `${weekdayName} at ${weekly[1]}:00`;
  const everyMinutes = everyMinutesPattern.exec(cron);
  // A step that does not divide 60 restarts each hour (*/45 fires at :00 and :45), so words would mislead.
  if (everyMinutes && 60 % Number(everyMinutes[1]) === 0)
    return `Every ${everyMinutes[1]} minutes`;
  return cron;
}
