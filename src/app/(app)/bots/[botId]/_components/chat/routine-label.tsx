import { IconRepeat } from "~/design-system/icons";

/** Stands in for the user bubble on a message a routine posted: just the routine's name. */
export function RoutineLabel({ name }: { name: string }) {
  return (
    <p className="flex items-center justify-center gap-1.5 text-body text-ink-secondary [&_svg]:size-4 [&_svg]:shrink-0">
      <IconRepeat />
      {name}
    </p>
  );
}
