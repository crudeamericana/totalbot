import { cx } from "../lib/cx";
import { SectionHeader, type SectionHeaderProps } from "./section-header";

export interface PageProps extends React.ComponentProps<"div"> {
  /**
   * `page` for a list or dashboard, `detail` for one item, `narrow` for
   * settings, forms and single messages, `full` for wide data tables.
   */
  width?: "page" | "detail" | "narrow" | "full";
  /**
   * `false` when the page sits inside a layout that already pads it, such as
   * a settings area with its own frame. The spacing between sections stays.
   */
  gutters?: boolean;
}

/**
 * The column a screen's content sits in. It owns width, gutters and the space
 * between its direct children (the sections), so no screen sets them by hand.
 */
export function Page({
  width = "page",
  gutters = true,
  className,
  ...props
}: PageProps) {
  return (
    <div
      data-slot="page"
      className={cx(
        "mx-auto flex w-full flex-col",
        gutters && "px-4 py-6 sm:px-6",
        width === "page" && "max-w-page gap-10",
        width === "full" && "gap-8",
        width === "detail" && "max-w-page-detail gap-10",
        width === "narrow" && "max-w-page-narrow gap-10",
        className,
      )}
      {...props}
    />
  );
}

export interface PageHeaderProps extends Omit<
  React.ComponentProps<"header">,
  "title"
> {
  /** A mark for the thing the page is about: an icon, a logo, an avatar. */
  media?: React.ReactNode;
  /** The thing's name. The top bar already names the destination. */
  title: React.ReactNode;
  /** One or two sentences under the title. */
  description?: React.ReactNode;
  /** Buttons for the whole page, at the far end. Main one last. */
  actions?: React.ReactNode;
  /** `stacked` puts the mark above the title, for a page that is one message. */
  layout?: "inline" | "stacked";
}

/** The top of a page about one thing: its mark, name, a line about it, and its actions. */
export function PageHeader({
  media,
  title,
  description,
  actions,
  layout = "inline",
  className,
  children,
  ...props
}: PageHeaderProps) {
  const stacked = layout === "stacked";
  return (
    <header
      data-slot="page-header"
      className={cx(
        "flex flex-wrap items-start justify-between gap-x-6 gap-y-3",
        className,
      )}
      {...props}
    >
      <div
        className={cx(
          "flex min-w-0",
          stacked ? "flex-col gap-3" : "items-center gap-3",
        )}
      >
        {media ? (
          <div className="flex shrink-0 text-ink-secondary [&>svg]:size-6">
            {media}
          </div>
        ) : null}
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-title text-balance text-ink">{title}</h2>
          {description ? (
            <p className="max-w-prose text-body text-pretty text-ink-secondary">
              {description}
            </p>
          ) : null}
          {children}
        </div>
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}

export interface PageSectionProps
  extends
    Omit<React.ComponentProps<"section">, "title">,
    Pick<
      SectionHeaderProps,
      "title" | "titleId" | "description" | "action" | "icon" | "level" | "size"
    > {}

/**
 * One section of a page, drawer or dialog: its `SectionHeader`, then content,
 * the same space apart everywhere. `size="sm"` and `level={3}` for a group in
 * something already titled; a note for the section goes inside, after content.
 */
export function PageSection({
  title,
  titleId,
  description,
  action,
  icon,
  level,
  size,
  className,
  children,
  ...props
}: PageSectionProps) {
  return (
    <section
      data-slot="page-section"
      aria-labelledby={titleId}
      className={cx("flex min-w-0 flex-col gap-3", className)}
      {...props}
    >
      <SectionHeader
        title={title}
        titleId={titleId}
        description={description}
        action={action}
        icon={icon}
        level={level}
        size={size}
      />
      {children}
    </section>
  );
}
