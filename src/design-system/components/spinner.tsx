import { cx } from "../lib/cx";

export interface SpinnerProps extends React.ComponentProps<"span"> {
  /** Diameter. Matches the icon size of the control it sits in. */
  size?: "xs" | "sm" | "md" | "lg";
  /** Announced to screen readers. Pass `null` when a visible label says it. */
  label?: string | null;
}

const sizes = {
  xs: "size-3",
  sm: "size-3.5",
  md: "size-4",
  lg: "size-6",
} as const;

/** An indeterminate progress ring. Inherits its colour from the text colour. */
export function Spinner({
  size = "md",
  label = "Loading",
  className,
  ...props
}: SpinnerProps) {
  return (
    <span
      role={label ? "status" : undefined}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
      className={cx("inline-flex shrink-0", sizes[size], className)}
      {...props}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        className="size-full animate-ds-spin"
        aria-hidden
      >
        <circle
          cx="8"
          cy="8"
          r="6.25"
          stroke="currentColor"
          strokeWidth="1.5"
          opacity="0.22"
        />
        <path
          d="M14.25 8A6.25 6.25 0 0 0 8 1.75"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="square"
        />
      </svg>
    </span>
  );
}
