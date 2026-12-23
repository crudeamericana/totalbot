"use client";

import {
  Popover as BasePopover,
  PopoverContent as BasePopoverContent,
  PopoverTitle as BasePopoverTitle,
  PopoverTrigger as BasePopoverTrigger,
} from "@ui-sdk/react/popover";
import { cx } from "../lib/cx";
import { popupMotion, popupSurface } from "../lib/recipes";

/** A floating panel anchored to the control that opened it. Holds open state. */
export const Popover = BasePopover;

/** The element that opens the popover. Pass a Button with `render`. */
export const PopoverTrigger = BasePopoverTrigger;

type BaseContentProps = React.ComponentProps<typeof BasePopoverContent>;
type FocusRef = React.RefObject<HTMLElement | null>;

/** Focus targets may also be given as refs. */
function focusTarget<Target>(target: Target | FocusRef | undefined) {
  if (target && typeof target === "object" && "current" in target) {
    return () => target.current;
  }
  return target;
}

export interface PopoverContentProps extends Omit<
  BaseContentProps,
  "className" | "children" | "style" | "initialFocus" | "finalFocus"
> {
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
  /** Which side of the trigger the panel opens on. Flips when there is no room. */
  side?: BaseContentProps["side"];
  /** How the panel lines up with the trigger along that side. */
  align?: BaseContentProps["align"];
  /** Gap between trigger and panel, in px. */
  sideOffset?: number;
  /** Shift along the alignment axis, in px. */
  alignOffset?: number;
  /** Where focus goes on open: a selector, an element, a ref or a function. */
  initialFocus?: BaseContentProps["initialFocus"] | FocusRef;
  /** Where focus goes on close. Defaults to the trigger. */
  finalFocus?: BaseContentProps["finalFocus"] | FocusRef;
}

/**
 * The panel itself, positioned against its trigger above the page. Sized by
 * its content up to 360px; set a width with `className` for forms.
 */
export function PopoverContent({
  side = "bottom",
  align = "center",
  sideOffset = 6,
  alignOffset,
  initialFocus,
  finalFocus,
  className,
  ...props
}: PopoverContentProps) {
  return (
    <BasePopoverContent
      side={side}
      align={align}
      sideOffset={sideOffset}
      alignOffset={alignOffset}
      collisionPadding={8}
      initialFocus={focusTarget(initialFocus)}
      finalFocus={focusTarget(finalFocus)}
      className={cx(
        popupSurface,
        popupMotion,
        "max-w-[min(360px,var(--available-width))] flex-col p-3 data-ending-style:flex data-open:flex",
        className,
      )}
      {...props}
    />
  );
}

export interface PopoverTitleProps extends Omit<
  React.ComponentProps<typeof BasePopoverTitle>,
  "className" | "children" | "style"
> {
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

/** Names the popover for assistive technology. Renders an `h2`. */
export function PopoverTitle({ className, ...props }: PopoverTitleProps) {
  return (
    <BasePopoverTitle
      className={cx("text-label text-ink", className)}
      {...props}
    />
  );
}
