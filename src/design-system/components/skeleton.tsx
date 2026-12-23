import { cx } from "../lib/cx";

const radii = {
  control: "rounded-control",
  box: "rounded-box",
  full: "rounded-full",
} as const;

export interface SkeletonProps extends React.ComponentProps<"div"> {
  /**
   * The corner of what it stands in for: `control` for a line of text or a
   * button, `box` for a card or row, `full` for an avatar or a pill.
   */
  radius?: keyof typeof radii;
}

/**
 * A placeholder block in the shape of content that is still loading. Size it
 * with `className` (`h-4 w-32`) and match its corner with `radius`.
 */
export function Skeleton({
  radius = "control",
  className,
  ...props
}: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={cx(
        radii[radius],
        "animate-ds-shimmer bg-wash bg-[linear-gradient(90deg,var(--ds-wash)_25%,var(--ds-wash-strong)_50%,var(--ds-wash)_75%)] bg-size-[200%_100%]",
        className,
      )}
      {...props}
    />
  );
}

export interface SkeletonTextProps extends React.ComponentProps<"div"> {
  /** Number of lines. The last is shorter when there is more than one. */
  lines?: number;
}

/** Lines of placeholder text on a 20px pitch, the same as `text-body`. */
export function SkeletonText({
  lines = 3,
  className,
  ...props
}: SkeletonTextProps) {
  return (
    <div
      aria-hidden
      className={cx("flex w-full flex-col gap-2 py-1", className)}
      {...props}
    >
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          className={cx(
            "h-3",
            lines > 1 && i === lines - 1 ? "w-3/5" : "w-full",
          )}
        />
      ))}
    </div>
  );
}
