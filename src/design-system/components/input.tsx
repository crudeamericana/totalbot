"use client";

import { Input as BaseInput } from "@ui-sdk/react/input";
import { cx } from "../lib/cx";
import { fieldChrome, fieldSize, type FieldSize } from "../lib/recipes";

/**
 * State styles for a chrome box that wraps the real control instead of being
 * it. `fieldChrome` reads state from the element itself; these read the same
 * state from the input inside.
 */
const boxState = [
  "has-[input[data-invalid]]:border-critical has-[input[aria-invalid=true]]:border-critical",
  "has-[input[data-invalid]:focus-visible]:shadow-[inset_0_0_0_1px_var(--color-critical)] has-[input[aria-invalid=true]:focus-visible]:shadow-[inset_0_0_0_1px_var(--color-critical)]",
  // Variants sort after `focus-field`, so hover would otherwise repaint the
  // border of a focused field.
  "has-[input:focus-visible]:border-focus",
  "has-[input[readonly]]:bg-sunken",
  "has-[input:disabled]:border-line has-[input:disabled]:bg-sunken has-[input:disabled]:text-ink-disabled has-[input:disabled]:cursor-not-allowed has-[input:disabled]:shadow-none",
].join(" ");

const iconSize = {
  sm: "[&_svg]:size-3.5",
  md: "[&_svg]:size-4",
  lg: "[&_svg]:size-4",
} as const;

export interface InputProps extends Omit<
  React.ComponentProps<typeof BaseInput>,
  "className" | "size" | "style" | "children"
> {
  /** Classes for the field's box: width, margin. */
  className?: string;
  /** Classes for the inner `input`, for example `font-mono`. */
  inputClassName?: string;
  /** Height and padding: 28, 32 or 40px tall. */
  size?: FieldSize;
  /** Decorative icon before the text. */
  iconStart?: React.ReactNode;
  /** Decorative icon after the text. */
  iconEnd?: React.ReactNode;
  /**
   * Content after the text that is not a plain icon: a unit, a Kbd, a clear
   * or reveal button.
   */
  trailing?: React.ReactNode;
  /** Marks the value as wrong. Inside a Field, set `invalid` on the Field instead. */
  invalid?: boolean;
  /** Inline styles for the inner `input`. */
  style?: React.CSSProperties;
}

/**
 * A single-line text field. Works on its own with an `aria-label`, or inside
 * a Field, which supplies the label, description and error. With
 * `type="search"` the box has the larger `box` radius.
 */
export function Input({
  size = "md",
  iconStart,
  iconEnd,
  trailing,
  invalid,
  className,
  inputClassName,
  ...props
}: InputProps) {
  return (
    <div
      data-slot={props.type === "search" ? "search" : "input"}
      className={cx(
        fieldChrome,
        fieldSize[size],
        boxState,
        iconSize[size],
        "flex w-full min-w-0 cursor-text items-center gap-2 [&_svg]:shrink-0",
        // A search box is rounder than a form field, which sets it apart.
        props.type === "search" && "rounded-box",
        className,
      )}
      // The box is the visible field, so a press on its padding or icons
      // goes to the input.
      onPointerDown={(event) => {
        const { target } = event;
        const onControl =
          target instanceof Element &&
          target.closest("input, button, a, [role='button']") !== null;
        if (onControl) return;
        event.preventDefault();
        event.currentTarget.querySelector("input")?.focus();
      }}
    >
      {iconStart ? (
        <span
          aria-hidden
          className="pointer-events-none flex shrink-0 text-ink-tertiary"
        >
          {iconStart}
        </span>
      ) : null}
      <BaseInput
        aria-invalid={invalid || undefined}
        className={cx(
          "min-w-0 flex-1 self-stretch bg-transparent outline-none placeholder:text-ink-tertiary disabled:cursor-not-allowed disabled:placeholder:text-ink-disabled",
          inputClassName,
        )}
        {...props}
      />
      {iconEnd ? (
        <span
          aria-hidden
          className="pointer-events-none flex shrink-0 text-ink-tertiary"
        >
          {iconEnd}
        </span>
      ) : null}
      {trailing ? (
        <span className="-mr-1 flex shrink-0 cursor-default items-center gap-1 text-label font-normal text-ink-tertiary">
          {trailing}
        </span>
      ) : null}
    </div>
  );
}
