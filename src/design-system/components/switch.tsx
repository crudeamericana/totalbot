"use client";

import { Switch as BaseSwitch, SwitchThumb } from "@ui-sdk/react/switch";
import { useId } from "react";
import { cx } from "../lib/cx";

const track = [
  "group/switch focus-ring rounded-control relative inline-flex shrink-0 items-center p-0.5",
  "bg-line-strong ease-snap cursor-pointer transition-[background-color] duration-100",
  // Stretch the hit area to at least 24px tall without moving the track.
  "before:absolute before:-inset-x-0.5 before:-inset-y-1.5 before:content-['']",
  "hover:bg-ink-disabled active:bg-ink-tertiary",
  "data-checked:bg-action data-checked:hover:bg-action-hover data-checked:active:bg-action-pressed",
  "data-invalid:outline-critical",
  "data-readonly:cursor-default",
  "data-disabled:bg-wash data-disabled:cursor-not-allowed",
  // Locked on still reads as on: the action colour, faded, where locked off is grey.
  "data-disabled:data-checked:bg-action/45",
].join(" ");

const sizes = {
  sm: {
    track: "h-3.5 w-6.5",
    thumb: "size-2.5 data-checked:translate-x-3",
    offset: "mt-0.5",
  },
  md: {
    track: "h-4.5 w-8",
    thumb: "size-3.5 data-checked:translate-x-3.5",
    offset: "",
  },
} as const;

export interface SwitchProps extends Omit<
  React.ComponentProps<typeof BaseSwitch>,
  "className" | "children" | "style"
> {
  style?: React.CSSProperties;
  /** Classes for the outermost element: the row when there is a label, the track otherwise. */
  className?: string;
  /** Track size: 26 by 14px or 32 by 18px. */
  size?: "sm" | "md";
  /** Text beside the switch. Clicking it toggles the switch. */
  label?: React.ReactNode;
  /** A second line under the label. Needs `label`. */
  description?: React.ReactNode;
}

/**
 * Turns a setting on or off with immediate effect.
 */
export function Switch({
  size = "md",
  label,
  description,
  className,
  ...props
}: SwitchProps) {
  const descriptionId = useId();
  const hasLabel = label !== undefined && label !== null;

  const control = (
    <BaseSwitch
      aria-describedby={hasLabel && description ? descriptionId : undefined}
      className={cx(
        track,
        sizes[size].track,
        hasLabel ? sizes[size].offset : className,
      )}
      {...props}
    >
      <SwitchThumb
        className={cx(
          "rounded-inner bg-on-action shadow-low transition-[translate] duration-150 ease-snap",
          "group-data-disabled/switch:bg-ink-disabled group-data-disabled/switch:shadow-none",
          "group-data-disabled/switch:group-data-checked/switch:bg-on-action",
          sizes[size].thumb,
        )}
      />
    </BaseSwitch>
  );

  if (!hasLabel) return control;

  return (
    <label
      className={cx(
        "group/option inline-flex w-fit cursor-pointer items-start gap-2.5 text-ink select-none",
        "has-[[data-disabled]]:cursor-not-allowed has-[[data-disabled]]:text-ink-disabled has-[[data-readonly]]:cursor-default",
        className,
      )}
    >
      {control}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={cx("text-label", !description && "font-normal")}>
          {label}
        </span>
        {description ? (
          <span
            id={descriptionId}
            className="text-caption text-pretty text-ink-secondary group-has-[[data-disabled]]/option:text-ink-disabled"
          >
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}
