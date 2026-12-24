"use client";

import { CreateBotForm } from "~/app/(app)/_components/create-bot-form";
import { Button } from "~/design-system/components/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/design-system/components/dialog";

/** The Add an extra assistant dialog the rail opens. Closing it drops what was chosen, so each opening starts fresh. */
export function CreateBotDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" className="text-start">
        <DialogHeader>
          <DialogTitle>Add an extra assistant</DialogTitle>
        </DialogHeader>
        <DialogBody>
          {open ? (
            <CreateBotForm
              cancel={
                <DialogClose render={<Button className="flex-1" />}>
                  Cancel
                </DialogClose>
              }
              onCreated={() => onOpenChange(false)}
            />
          ) : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
