"use client";

import {
  Dialog as BaseDialog,
  DialogBackdrop as BaseDialogBackdrop,
  DialogClose as BaseDialogClose,
  DialogContent as BaseDialogContent,
  DialogDescription as BaseDialogDescription,
  DialogTitle as BaseDialogTitle,
  DialogTrigger as BaseDialogTrigger,
} from "@ui-sdk/react/dialog";
import {
  AlertDialog as BaseAlertDialog,
  AlertDialogBackdrop as BaseAlertDialogBackdrop,
  AlertDialogClose as BaseAlertDialogClose,
  AlertDialogContent as BaseAlertDialogContent,
  AlertDialogDescription as BaseAlertDialogDescription,
  AlertDialogTitle as BaseAlertDialogTitle,
  AlertDialogTrigger as BaseAlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { createContext, useContext } from "react";
import { IconXmark } from "~/design-system/icons";
import { cx } from "../lib/cx";
import { IconButton } from "./button";

/**
 * Whether the dialog around a part asks a question that must be answered. UI
 * SDK draws that as its own alert dialog, whose parts only work inside it, so
 * each part below picks the alert one when set; screens use the same parts.
 */
const AlertContext = createContext(false);
const useAlert = () => useContext(AlertContext);

// A controller is typed for one kit's close reasons, so it cannot drive both.
export interface DialogProps extends Omit<
  React.ComponentProps<typeof BaseDialog>,
  "controller"
> {
  /**
   * A question that must be answered, such as a delete: announced as an alert,
   * not closed by a click outside, no corner close button, so the answer is a
   * button (or Escape). Most screens want `ConfirmDialog`, built on this.
   */
  alert?: boolean;
}

/** A modal window for a focused task. Holds open state for its parts. */
export function Dialog({ alert = false, ...props }: DialogProps) {
  return (
    <AlertContext value={alert}>
      {alert ? <BaseAlertDialog {...props} /> : <BaseDialog {...props} />}
    </AlertContext>
  );
}

/** The element that opens the dialog. Pass a Button with `render`. */
export function DialogTrigger(
  props: Omit<React.ComponentProps<typeof BaseDialogTrigger>, "controller">,
) {
  return useAlert() ? (
    <BaseAlertDialogTrigger {...props} />
  ) : (
    <BaseDialogTrigger {...props} />
  );
}

/** Closes the dialog. Pass a Button with `render`. */
export function DialogClose(
  props: React.ComponentProps<typeof BaseDialogClose>,
) {
  return useAlert() ? (
    <BaseAlertDialogClose {...props} />
  ) : (
    <BaseDialogClose {...props} />
  );
}

type BaseContentProps = React.ComponentProps<typeof BaseDialogContent>;
type FocusRef = React.RefObject<HTMLElement | null>;

/** Focus targets may also be given as refs. */
function focusTarget<Target>(
  target: Target | FocusRef,
): Target | (() => HTMLElement | null) {
  if (target && typeof target === "object" && "current" in target) {
    return () => target.current;
  }
  return target;
}

export interface DialogContentProps extends Omit<
  BaseContentProps,
  "className" | "children" | "initialFocus" | "finalFocus"
> {
  /** Where focus goes on open: a selector, an element, a ref or a function. */
  initialFocus?: BaseContentProps["initialFocus"] | FocusRef;
  /** Where focus goes on close. Defaults to the trigger. */
  finalFocus?: BaseContentProps["finalFocus"] | FocusRef;
  className?: string;
  children?: React.ReactNode;
  /** Max width of the window. `full` fills the screen less a margin, for a viewer such as a lightbox. */
  size?: "sm" | "md" | "lg" | "full";
  /** Hide the corner close button, for flows that must end with a choice. An `alert` dialog has none. */
  hideClose?: boolean;
}

const widths = {
  sm: "max-w-[400px]",
  md: "max-w-[520px]",
  lg: "max-w-[720px]",
  full: "h-[calc(100dvh-6rem)] w-[calc(100%-6rem)] max-h-none",
} as const;

// The scrim behind a dialog or confirm.
const dialogBackdrop =
  "bg-scrim ease-snap fixed inset-0 transition-opacity duration-150 data-ending-style:opacity-0 data-closed:opacity-0 data-starting-style:opacity-0";

/** The window itself, shown above the page over a scrim. */
export function DialogContent({
  size = "md",
  hideClose = false,
  initialFocus,
  finalFocus,
  className,
  children,
  ...props
}: DialogContentProps) {
  const alert = useAlert();
  const contentProps = {
    initialFocus: focusTarget<BaseContentProps["initialFocus"]>(initialFocus),
    finalFocus: focusTarget<BaseContentProps["finalFocus"]>(finalFocus),
    className: cx(
      "fixed inset-0 m-auto h-fit max-h-[min(720px,calc(100dvh-2rem))] w-[calc(100%-2rem)] flex-col rounded-popup border border-line bg-surface font-sans text-body text-ink shadow-high outline-none data-ending-style:flex data-open:flex",
      "transition-[opacity,scale,translate] duration-200 ease-soft",
      "data-starting-style:translate-y-1 data-starting-style:scale-[0.98] data-starting-style:opacity-0",
      "data-closed:scale-[0.98] data-closed:opacity-0 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-ending-style:duration-100",
      widths[size],
      className,
    ),
    ...props,
  };
  // An alert has no corner close button: the answer is one of its buttons.
  return alert ? (
    <>
      <BaseAlertDialogBackdrop className={dialogBackdrop} />
      <BaseAlertDialogContent {...contentProps}>
        {children}
      </BaseAlertDialogContent>
    </>
  ) : (
    <>
      <BaseDialogBackdrop className={dialogBackdrop} />
      <BaseDialogContent {...contentProps}>
        {children}
        {hideClose ? null : (
          <BaseDialogClose
            render={
              <IconButton
                aria-label="Close"
                size="sm"
                className="absolute top-3 right-3"
              >
                <IconXmark />
              </IconButton>
            }
          />
        )}
      </BaseDialogContent>
    </>
  );
}

/**
 * Title and description block. Only the title leaves room for the close
 * button: the description runs the full width, to the same edge as the body.
 */
export function DialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cx("flex flex-col gap-1 px-5 pt-5 pb-4", className)}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: Omit<React.ComponentProps<typeof BaseDialogTitle>, "className"> & {
  className?: string;
}) {
  const alert = useAlert();
  // Clear of the corner close button, which an alert does not have.
  const titleClassName = cx(
    "text-heading text-ink",
    !alert && "pr-8",
    className,
  );
  return alert ? (
    <BaseAlertDialogTitle className={titleClassName} {...props} />
  ) : (
    <BaseDialogTitle className={titleClassName} {...props} />
  );
}

export function DialogDescription({
  className,
  ...props
}: Omit<React.ComponentProps<typeof BaseDialogDescription>, "className"> & {
  className?: string;
}) {
  // Pretty, not balanced: balancing ends every line short of the body's
  // edge, which reads as a box squeezed for no reason.
  const descriptionClassName = cx(
    "text-body text-pretty text-ink-secondary",
    className,
  );
  return useAlert() ? (
    <BaseAlertDialogDescription className={descriptionClassName} {...props} />
  ) : (
    <BaseDialogDescription className={descriptionClassName} {...props} />
  );
}

/** Scrollable content area between header and footer. */
export function DialogBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cx("min-h-0 flex-1 overflow-y-auto px-5 pb-5", className)}
      {...props}
    />
  );
}

/** Action row. Put the confirming action last, named for the job ("Create bot"). */
export function DialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cx(
        "flex items-center justify-end gap-2 rounded-b-[calc(var(--radius-popup)-1px)] border-t border-line bg-sunken px-5 py-3",
        className,
      )}
      {...props}
    />
  );
}
