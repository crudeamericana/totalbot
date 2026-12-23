"use client";

import { useId, useRef, useState } from "react";
import { cx } from "../lib/cx";
import { fieldChrome, fieldSize } from "../lib/recipes";
import { Button } from "./button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  type DialogContentProps,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog";

export interface ConfirmDialogProps {
  /** Whether the dialog is open. Omit to let `trigger` control it. */
  open?: boolean;
  /** Called when the dialog asks to open or close. Not called while `onConfirm` is pending. */
  onOpenChange?: (open: boolean) => void;
  /** The question, naming the action and its object: "Delete project acme-prod?" */
  title: React.ReactNode;
  /** What will happen, and whether it can be undone. */
  description?: React.ReactNode;
  /** Label of the confirming button. Repeat the verb from the title. */
  confirmLabel: string;
  /** Label of the dismissing button. */
  cancelLabel?: string;
  /** `critical` for actions that destroy something. */
  tone?: "default" | "critical";
  /**
   * Runs when the user confirms. If it returns a promise, the confirm button
   * shows its loading state until it settles; the dialog closes when it
   * resolves and stays open when it rejects.
   */
  onConfirm: () => void | Promise<unknown>;
  /**
   * A string the user must type exactly before the confirm button is enabled.
   * For actions that cannot be undone, such as deleting a project.
   */
  confirmText?: string;
  /** An element that opens the dialog, usually a Button. */
  trigger?: React.ReactElement<Record<string, unknown>>;
  /** Where focus goes on close, when the confirmed action removes what opened the dialog. */
  finalFocus?: DialogContentProps["finalFocus"];
}

/**
 * Asks the user to confirm an action before it runs. Covers the whole flow:
 * the question, the pending state and typing a name to confirm.
 */
export function ConfirmDialog({
  open: openProp,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  onConfirm,
  confirmText,
  trigger,
  finalFocus,
}: ConfirmDialogProps) {
  const [openState, setOpenState] = useState(false);
  const [pending, setPending] = useState(false);
  const [typed, setTyped] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();

  const open = openProp ?? openState;
  const matches = confirmText === undefined || typed === confirmText;

  function setOpen(next: boolean) {
    // A request in flight cannot be abandoned by closing the dialog.
    if (pending) return;
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  }

  async function confirm() {
    if (pending || !matches) return;
    const result = onConfirm();
    if (!(result instanceof Promise)) {
      setOpen(false);
      return;
    }
    setPending(true);
    try {
      await result;
    } catch {
      // The caller reports the failure; the dialog stays open to retry.
      setPending(false);
      return;
    }
    setPending(false);
    if (openProp === undefined) setOpenState(false);
    onOpenChange?.(false);
  }

  return (
    <Dialog
      alert
      open={open}
      onOpenChange={(next) => setOpen(next)}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) setTyped("");
      }}
    >
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent
        size="sm"
        // Destructive dialogs open on the safe choice, or on the field that
        // unlocks the action.
        initialFocus={confirmText === undefined ? cancelRef : inputRef}
        finalFocus={finalFocus}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        {confirmText === undefined ? null : (
          <DialogBody>
            <form
              className="flex flex-col gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                void confirm();
              }}
            >
              <label
                htmlFor={inputId}
                className="text-label font-normal text-ink"
              >
                Type{" "}
                <span className="font-mono font-medium text-ink select-all">
                  {confirmText}
                </span>{" "}
                to confirm
              </label>
              <input
                ref={inputRef}
                id={inputId}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                disabled={pending}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className={cx(fieldChrome, fieldSize.md, "w-full font-mono")}
              />
            </form>
          </DialogBody>
        )}
        <DialogFooter>
          <Button
            ref={cancelRef}
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "critical" ? "critical" : "primary"}
            disabled={!matches}
            loading={pending}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
