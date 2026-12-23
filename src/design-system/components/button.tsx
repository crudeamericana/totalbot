"use client";

import { Button as BaseButton } from "@ui-sdk/react/button";
import type { VariantProps } from "class-variance-authority";
import { buttonVariants } from "../lib/button-variants";
import { cx } from "../lib/cx";
import { Spinner } from "./spinner";

type BaseButtonProps = React.ComponentProps<typeof BaseButton>;

type ButtonVariants = VariantProps<typeof buttonVariants>;

export interface ButtonProps
  extends
    Omit<BaseButtonProps, "className" | "children" | "style">,
    Pick<ButtonVariants, "variant" | "size"> {
  className?: string;
  /** Icon before the label. */
  iconStart?: React.ReactNode;
  /** Icon after the label. */
  iconEnd?: React.ReactNode;
  /**
   * Shows a spinner and blocks activation while keeping the button focusable.
   * The spinner takes the place of `iconStart` when there is one; otherwise it
   * overlays the label so the width does not change.
   */
  loading?: boolean;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}

/**
 * Triggers an action. `secondary` is the default; use one `primary` per view.
 * To render a link, pass `render={<Link href="…" />}`: it keeps its link semantics.
 */
export function Button({
  variant,
  size,
  iconStart,
  iconEnd,
  loading = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const spinnerSize = size === "lg" || size === "md" || !size ? "md" : "sm";
  const overlaySpinner = loading && !iconStart;

  return (
    <BaseButton
      disabled={disabled || loading}
      focusableWhenDisabled={loading || props.focusableWhenDisabled}
      aria-busy={loading || undefined}
      className={cx(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading && iconStart ? (
        <Spinner size={spinnerSize} label={null} />
      ) : (
        iconStart
      )}
      {/* `visibility` inherits through `display: contents`, so the label
          keeps its width while the spinner sits over it. */}
      <span className={overlaySpinner ? "invisible contents" : "contents"}>
        {children}
      </span>
      {overlaySpinner ? (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner size={spinnerSize} label={null} />
        </span>
      ) : null}
      {iconEnd}
    </BaseButton>
  );
}

export interface IconButtonProps
  extends
    Omit<BaseButtonProps, "className" | "children" | "style">,
    Pick<ButtonVariants, "variant" | "size"> {
  className?: string;
  /** The icon. */
  children: React.ReactNode;
  /** Required: an icon alone has no accessible name. */
  "aria-label": string;
  loading?: boolean;
  style?: React.CSSProperties;
}

/** A square button holding a single icon. Defaults to the `ghost` variant. */
export function IconButton({
  variant = "ghost",
  size,
  loading = false,
  disabled,
  className,
  children,
  ...props
}: IconButtonProps) {
  return (
    <BaseButton
      disabled={disabled || loading}
      focusableWhenDisabled={loading || props.focusableWhenDisabled}
      aria-busy={loading || undefined}
      className={cx(
        buttonVariants({ variant, size, iconOnly: true }),
        className,
      )}
      {...props}
    >
      {loading ? (
        <Spinner
          size={size === "xs" || size === "sm" ? "sm" : "md"}
          label={null}
        />
      ) : (
        children
      )}
    </BaseButton>
  );
}
