import { cx } from "../lib/cx";

export interface SectionHeaderProps extends Omit<
  React.ComponentProps<"div">,
  "title"
> {
  /** The section's name. Rendered as an `h2`. */
  title: React.ReactNode;
  /** The `id` of the heading, for the section's `aria-labelledby`. */
  titleId?: string;
  /** A small icon before the title, when the section has a mark of its own. */
  icon?: React.ReactNode;
  /** One line under the title saying what the section holds. */
  description?: React.ReactNode;
  /** The one thing to do with the whole section, such as a ghost `Button`. */
  action?: React.ReactNode;
  /** Heading level: 2 for a section of a page, 3 for one inside another. */
  level?: 2 | 3;
  /**
   * `md` for a section of a page. `sm` for a group inside something already
   * titled: a drawer, a card, the days of a list.
   */
  size?: "md" | "sm";
}

/**
 * The line above a section of a page: its name at the start, and at the end
 * the one action for all of it, such as seeing the full list. Same height with
 * or without an action, so sections line up down the page.
 */
export function SectionHeader({
  title,
  titleId,
  icon,
  description,
  action,
  level = 2,
  size = "md",
  className,
  ...props
}: SectionHeaderProps) {
  const Heading = level === 3 ? "h3" : "h2";
  const sm = size === "sm";
  return (
    <div className={cx("flex flex-col gap-0.5", className)} {...props}>
      <div
        className={cx(
          "flex items-center justify-between gap-3",
          sm ? "min-h-5" : "min-h-7",
        )}
      >
        <Heading
          id={titleId}
          className={cx(
            "flex min-w-0 items-center gap-1.5 [&_svg]:shrink-0",
            sm
              ? "type-eyebrow text-ink-tertiary [&_svg]:size-3.5"
              : "text-body-lg font-medium text-ink [&_svg]:size-4",
          )}
        >
          {icon}
          <span className="truncate">{title}</span>
        </Heading>
        {action}
      </div>
      {description ? (
        <p className="text-label font-normal text-pretty text-ink-secondary">
          {description}
        </p>
      ) : null}
    </div>
  );
}
