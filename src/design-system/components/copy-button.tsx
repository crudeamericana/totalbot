"use client";

import { IconCheck, IconCopy } from "~/design-system/icons";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "./button";
import { Tooltip } from "./tooltip";

export interface CopyButtonProps {
  /** Text placed on the clipboard. */
  value: string;
  /** Accessible name and tooltip. */
  label?: string;
  size?: "xs" | "sm" | "md";
  className?: string;
}

/** Copies a value and confirms with a check for two seconds. */
export function CopyButton({
  value,
  label = "Copy",
  size = "sm",
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be denied (insecure context, permissions). Stay quiet:
      // the text is still selectable.
    }
  }

  return (
    <Tooltip content={copied ? "Copied" : label}>
      <IconButton
        aria-label={copied ? "Copied" : label}
        size={size}
        onClick={copy}
        className={className}
      >
        {copied ? <IconCheck className="text-positive-ink" /> : <IconCopy />}
      </IconButton>
    </Tooltip>
  );
}
