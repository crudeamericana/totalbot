import { cx } from "../lib/cx";

export interface EmptyStateProps extends Omit<
  React.ComponentProps<"div">,
  "title"
> {
  /** An icon for the kind of thing that is missing. */
  icon?: React.ReactNode;
  /** What is empty, or what went wrong. */
  title: React.ReactNode;
  /** Why, and what to do next. */
  description?: React.ReactNode;
  /** Buttons. Put the main one first. */
  actions?: React.ReactNode;
  /** `sm` inside a card or table, `md` when it is the whole page. */
  size?: "sm" | "md";
  /** `critical` when loading failed. Pair it with a retry action. */
  tone?: "neutral" | "critical";
}

/**
 * What a view shows when there is nothing to list or loading failed: say
 * what belongs here and offer the action that fills it.
 */
export function EmptyState({
  icon,
  title,
  description,
  actions,
  size = "md",
  tone = "neutral",
  className,
  children,
  ...props
}: EmptyStateProps) {
  const sm = size === "sm";
  return (
    <div
      className={cx(
        "flex w-full flex-col items-center text-center text-ink",
        sm ? "px-4 py-8" : "px-6 py-16",
        className,
      )}
      {...props}
    >
      {icon ? (
        <div
          aria-hidden
          className={cx(
            // The icon stands on its own: no tile around it.
            "flex shrink-0",
            sm ? "mb-2.5 [&_svg]:size-5" : "mb-3 [&_svg]:size-6",
            tone === "critical" ? "text-critical-ink" : "text-ink-tertiary",
          )}
        >
          {icon}
        </div>
      ) : null}
      <div
        className={cx(
          "text-balance",
          sm ? "text-label text-ink" : "text-heading text-ink",
        )}
      >
        {title}
      </div>
      {description ? (
        <p
          className={cx(
            // Balanced, so two lines are about the same length and no word
            // is left alone on the last one.
            "text-balance text-ink-secondary",
            sm
              ? "mt-0.5 max-w-[44ch] text-label font-normal"
              : "mt-1 max-w-[52ch] text-body",
          )}
        >
          {description}
        </p>
      ) : null}
      {children}
      {actions ? (
        <div
          className={cx(
            "flex flex-wrap items-center justify-center gap-2",
            sm ? "mt-4" : "mt-5",
          )}
        >
          {actions}
        </div>
      ) : null}
    </div>
  );
}
