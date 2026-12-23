import "server-only";
import { CronExpressionParser } from "cron-parser";
import {
  InvalidCronError,
  InvalidTimeZoneError,
  RoutineTooFrequentError,
} from "~/server/routines/errors";

const minimumGapMilliseconds = 15 * 60 * 1000;
const occurrencesChecked = 200;
const frequencyCheckStart = new Date("2027-01-01T00:00:00Z");

const knownTimeZones = new Set([...Intl.supportedValuesOf("timeZone"), "UTC"]);

type ScheduleInput = { cron: string; timezone: string };

function parseCron(input: ScheduleInput, currentDate: Date) {
  try {
    return CronExpressionParser.parse(input.cron, {
      tz: input.timezone,
      currentDate,
    });
  } catch {
    throw new InvalidCronError();
  }
}

export function checkRoutineSchedule(input: ScheduleInput): void {
  if (!knownTimeZones.has(input.timezone)) throw new InvalidTimeZoneError();
  const expression = parseCron(input, frequencyCheckStart);
  const times = expression
    .take(occurrencesChecked)
    .map((occurrence) => occurrence.toDate().getTime());
  const tooClose = times.some(
    (time, index) =>
      index > 0 && time - (times[index - 1] ?? 0) < minimumGapMilliseconds,
  );
  if (tooClose) throw new RoutineTooFrequentError();
}

export function nextOccurrence(input: ScheduleInput & { after: Date }): Date {
  return parseCron(input, input.after).next().toDate();
}
