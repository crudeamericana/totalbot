"use client";

import {
  Radio as BaseRadio,
  RadioGroup as BaseRadioGroup,
  RadioIndicator,
} from "@ui-sdk/react/radio";
import { useId } from "react";
import { cx } from "../lib/cx";

type BaseRadioGroupProps = React.ComponentProps<typeof BaseRadioGroup<string>>;
type ValueChangeDetails = Parameters<
  NonNullable<BaseRadioGroupProps["onValueChange"]>
>[1];
type BaseRadioProps = React.ComponentProps<typeof BaseRadio>;

export interface RadioGroupProps<Value extends string = string> extends Omit<
  BaseRadioGroupProps,
  | "className"
  | "children"
  | "style"
  | "value"
  | "defaultValue"
  | "onValueChange"
  | "controller"
> {
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  /** The chosen option. Use when controlled. */
  value?: Value | null;
  /** The option chosen at first. Use when uncontrolled. */
  defaultValue?: Value | null;
  /** Called with the chosen option's value. */
  onValueChange?: (value: Value, details: ValueChangeDetails) => void;
  /** Lays the options out in a column or a row. Arrow keys work in both. */
  orientation?: "vertical" | "horizontal";
}

/**
 * Picks exactly one option from a short list. Holds the value for the Radio
 * options inside it. Label it with `aria-labelledby`.
 */
export function RadioGroup<Value extends string = string>({
  orientation = "vertical",
  className,
  onValueChange,
  ...props
}: RadioGroupProps<Value>) {
  return (
    <BaseRadioGroup<Value>
      // UI SDK reports `null` when a form reset leaves nothing chosen.
      // `onValueChange` promises a value, so that case is not passed on.
      onValueChange={
        onValueChange
          ? (next, details) => {
              if (next !== null) onValueChange(next, details);
            }
          : undefined
      }
      className={cx(
        "flex",
        orientation === "vertical" && "flex-col items-start gap-2.5",
        orientation === "horizontal" &&
          "flex-row flex-wrap items-start gap-x-5 gap-y-2.5",
        className,
      )}
      {...props}
    />
  );
}

const circle = [
  "group/radio rounded-full relative inline-flex size-4 shrink-0 items-center justify-center",
  "border border-line-strong bg-surface shadow-low",
  "ease-snap cursor-pointer transition-[background-color,border-color] duration-100",
  // 16px circle, 24px hit area.
  "before:absolute before:-inset-1 before:content-['']",
  "hover:border-ink-tertiary active:bg-wash",
  "data-checked:border-action data-checked:border-[1.5px] data-checked:hover:border-action-hover",
  "data-invalid:border-critical",
  "data-readonly:cursor-default",
  "data-disabled:border-line data-disabled:bg-wash data-disabled:cursor-not-allowed data-disabled:shadow-none",
].join(" ");

function Dot() {
  return (
    <RadioIndicator
      keepMounted
      className="size-2 scale-50 rounded-full bg-action opacity-0 transition-[scale,opacity] duration-100 ease-snap group-data-disabled/radio:bg-ink-disabled data-checked:scale-100 data-checked:opacity-100"
    />
  );
}

interface OptionTextProps {
  label: React.ReactNode;
  description?: React.ReactNode;
  descriptionId: string;
}

function OptionText({ label, description, descriptionId }: OptionTextProps) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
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
  );
}

export interface RadioProps<Value extends string = string> extends Omit<
  BaseRadioProps,
  "className" | "children" | "style" | "value"
> {
  /** What the group's value becomes when this option is chosen. */
  value: Value;
  style?: React.CSSProperties;
  /** Classes for the outermost element: the row when there is a label, the circle otherwise. */
  className?: string;
  /** Text beside the circle. Clicking it selects the option. */
  label?: React.ReactNode;
  /** A second line under the label. Needs `label`. */
  description?: React.ReactNode;
}

/** One option in a RadioGroup: a circle with a label beside it. */
export function Radio<Value extends string = string>({
  label,
  description,
  className,
  ...props
}: RadioProps<Value>) {
  const descriptionId = useId();
  const hasLabel = label !== undefined && label !== null;

  const control = (
    <BaseRadio
      aria-describedby={hasLabel && description ? descriptionId : undefined}
      className={cx(circle, "focus-ring", hasLabel ? "mt-px" : className)}
      {...props}
    >
      <Dot />
    </BaseRadio>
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
      <OptionText
        label={label}
        description={description}
        descriptionId={descriptionId}
      />
    </label>
  );
}
