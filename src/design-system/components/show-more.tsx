"use client";

import { Button as BaseButton } from "@ui-sdk/react/button";
import { IconChevronDown } from "../icons";
import { cx } from "../lib/cx";
import { Spinner } from "./spinner";

export interface ShowMoreProps extends Omit<
  React.ComponentProps<typeof BaseButton>,
  "className" | "children" | "style"
> {
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  /** Shows a spinner in place of the chevron and blocks a second press. */
  loading?: boolean;
}

/**
 * Reveals the rest of the list or table it sits directly after. Quiet text, not
 * a button box: it belongs to the list, not with the page's real actions. Say
 * what appears when you know ("Show 24 more"); the default is "Show more".
 */
export function ShowMore({
  loading = false,
  disabled,
  className,
  children = "Show more",
  ...props
}: ShowMoreProps) {
  return (
    <BaseButton
      disabled={disabled || loading}
      focusableWhenDisabled={loading || props.focusableWhenDisabled}
      aria-busy={loading || undefined}
      className={cx(
        "flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-control text-label font-normal text-ink-secondary focus-ring transition-colors duration-100 select-none",
        "hover:bg-wash hover:text-ink data-disabled:cursor-default",
        "[&_svg]:size-3.5 [&_svg]:shrink-0",
        className,
      )}
      {...props}
    >
      {children}
      {loading ? <Spinner size="sm" label={null} /> : <IconChevronDown />}
    </BaseButton>
  );
}
