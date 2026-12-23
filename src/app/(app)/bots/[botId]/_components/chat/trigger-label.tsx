import { IconBoltOutline } from "~/design-system/icons";

/** Stands in for the user bubble on a message a trigger posted: just the trigger's name. */
export function TriggerLabel({ name }: { name: string }) {
  return (
    <p className="flex items-center justify-center gap-1.5 text-body text-ink-secondary [&_svg]:size-4 [&_svg]:shrink-0">
      <IconBoltOutline />
      {name}
    </p>
  );
}
