import { cloneElement, isValidElement } from "react";
import { cx } from "../lib/cx";

// No `ref`: the element is a `ul` or an `ol`, whose ref types differ.
export interface ItemListProps extends Omit<React.ComponentProps<"ul">, "ref"> {
  /**
   * How many columns follow the title: whose it is, when, its status, and
   * the actions, which count as one. Every row gets the same ones, so they
   * line up down the list.
   */
  columns?: 0 | 1 | 2 | 3 | 4;
  /**
   * `plain` drops the border, the fill and the side padding, for a list
   * inside a card or panel that already has them.
   */
  variant?: "card" | "plain";
  /** `critical` edges the list in red, for a danger zone. */
  tone?: "neutral" | "critical";
  /**
   * Numbers the rows, for steps taken in order. Renders an `ol`. A row
   * without `media` shows its number; a row with `media` shows that instead.
   */
  ordered?: boolean;
}

const tracks = {
  0: "sm:grid-cols-[minmax(0,1fr)]",
  1: "sm:grid-cols-[minmax(0,1fr)_auto]",
  2: "sm:grid-cols-[minmax(0,1fr)_auto_auto]",
  3: "sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]",
  4: "sm:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto]",
} as const;

/**
 * A bordered list of rows, each a title with a line of detail and a few
 * things at the end. The columns belong to the list, not to each row, so a
 * badge, a time or a button starts at the same place in every row.
 */
export function ItemList({
  columns = 1,
  variant = "card",
  tone = "neutral",
  ordered = false,
  className,
  ...props
}: ItemListProps) {
  const List = ordered ? "ol" : "ul";
  return (
    <List
      data-slot="item-list"
      data-variant={variant}
      data-ordered={ordered ? "" : undefined}
      className={cx(
        // A numbered list counts its own rows, so the numbers cannot be left out.
        ordered && "[counter-reset:item]",
        "group/items divide-y sm:grid sm:gap-x-5",
        tone === "critical" ? "divide-critical-line" : "divide-line",
        tracks[columns],
        variant === "card" && "rounded-box border bg-surface",
        variant === "card" &&
          (tone === "critical" ? "border-critical-line" : "border-line"),
        className,
      )}
      {...props}
    />
  );
}

export interface ItemProps extends Omit<React.ComponentProps<"li">, "title"> {
  /** A logo, avatar or icon before the title, at its own size. */
  media?: React.ReactNode;
  /**
   * `start` lines the media up with the title, for a tall row: a step with
   * a number, a row that opens up. `center` suits a logo beside two lines.
   */
  mediaAlign?: "center" | "start";
  /** What the row is. One line where it can be. */
  title: React.ReactNode;
  /**
   * One short line under the title: the one thing a reader needs before
   * acting. Other facts are columns, or live in the detail view.
   */
  description?: React.ReactNode;
  /**
   * The `id` of the row's control, when the row is a setting: the title
   * becomes that control's label, so pressing it works the control.
   */
  labelFor?: string;
  /**
   * The row's `ItemCell`s, one for each of the list's columns, in order.
   * Leave a column blank with an empty `ItemCell`.
   */
  children?: React.ReactNode;
  /**
   * For a row that goes to its own page: `link={<Link href="…" />}`. It wraps
   * the title and stretches over the row, so the whole row is the link (opens in
   * a new tab like one) while buttons inside still work on their own.
   */
  link?: React.ReactElement<{ className?: string; children?: React.ReactNode }>;
  /** Under the title and its line: a meter or a bar that belongs to the row. */
  footer?: React.ReactNode;
  /**
   * Opens the row's detail. The whole row becomes pressable: it highlights
   * on hover, takes focus, and answers Enter and Space. Buttons and links
   * inside it keep working on their own.
   */
  onOpen?: () => void;
  /** Marks the row whose detail is open. */
  selected?: boolean;
}

// A press on a control in the row, or in a dialog or menu the row opened,
// belongs there. React bubbles the latter through the row though they are
// drawn elsewhere, so they are told apart by not being in the row's element.
function own(target: EventTarget, row: HTMLElement) {
  if (target === row) return true;
  if (!(target instanceof Element) || !row.contains(target)) return false;
  const control = target.closest(
    "button, a, input, select, textarea, label, [role=menuitem], [role=switch], [role=checkbox]",
  );
  return !control || !row.contains(control);
}

/** One row of an `ItemList`. */
export function Item({
  media,
  mediaAlign = "center",
  title,
  description,
  labelFor,
  link,
  footer,
  onOpen,
  selected = false,
  className,
  children,
  ...props
}: ItemProps) {
  return (
    <li
      data-slot="item"
      data-selected={selected ? "" : undefined}
      {...(onOpen
        ? {
            tabIndex: 0,
            onClick: (event: React.MouseEvent<HTMLLIElement>) => {
              if (own(event.target, event.currentTarget)) onOpen();
            },
            onKeyDown: (event: React.KeyboardEvent<HTMLLIElement>) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onOpen();
              }
            },
          }
        : null)}
      className={cx(
        (onOpen || link) &&
          "transition-colors duration-100 first:rounded-t-box last:rounded-b-box hover:bg-wash data-selected:bg-wash",
        onOpen && "cursor-pointer focus-ring",
        // The link's hit area is the row; controls in the row sit above it.
        link &&
          "relative [&_[data-slot=item-actions]]:relative [&_[data-slot=item-actions]]:z-10",
        // Cells stack under the title on narrow screens and take the list's
        // columns from `sm`. Rows are at least as tall as one with a button, so
        // a row with only a badge does not sit shorter than its neighbours.
        "flex min-h-14 flex-wrap items-center gap-x-5 gap-y-2 py-3",
        "group-data-ordered/items:[counter-increment:item]",
        "px-4 group-data-[variant=plain]/items:px-0",
        "sm:col-span-full sm:grid sm:grid-cols-subgrid sm:gap-x-5",
        className,
      )}
      {...props}
    >
      <div
        className={cx(
          "flex min-w-0 basis-full gap-3 sm:basis-auto",
          mediaAlign === "start" ? "items-start" : "items-center",
        )}
      >
        {media ? (
          <div className="flex shrink-0">{media}</div>
        ) : (
          // In a numbered list a row without media of its own shows its number.
          <span
            aria-hidden
            className="hidden size-5 shrink-0 items-center justify-center text-label text-ink-tertiary tabular-nums group-data-ordered/items:flex before:content-[counter(item)]"
          />
        )}
        <div className="min-w-0 flex-1">
          {labelFor ? (
            <label
              htmlFor={labelFor}
              className="block cursor-pointer text-label text-pretty text-ink"
            >
              {title}
            </label>
          ) : link && isValidElement(link) ? (
            cloneElement(link, {
              className: cx(
                "text-label text-ink focus-ring rounded-control block text-pretty after:absolute after:inset-0",
                link.props.className,
              ),
              children: title,
            })
          ) : (
            <div className="text-label text-pretty text-ink">{title}</div>
          )}
          {description ? (
            // No narrower measure than the row gives it: a cap inside a wide row
            // breaks the line early and strands two words on the next.
            <div className="mt-0.5 text-caption text-pretty text-ink-secondary">
              {description}
            </div>
          ) : null}
          {footer ? <div className="mt-2">{footer}</div> : null}
        </div>
      </div>
      {children}
    </li>
  );
}

export interface ItemCellProps extends React.ComponentProps<"div"> {
  /** `end` for figures and for the last column, so their right edges meet. */
  align?: "start" | "end";
  /** Two short lines, one above the other: a team and a time. */
  stacked?: boolean;
  /**
   * A figure: an amount, a count. Right-aligned in the full text colour with
   * tabular digits, so a column of them lines up.
   */
  numeric?: boolean;
  /**
   * A fixed width for the column, when several lists on one screen must share
   * it (a list for each day). Columns inside one list already agree.
   */
  width?: "sm" | "md" | "lg";
}

const widths = { sm: "sm:w-20", md: "sm:w-32", lg: "sm:w-44" } as const;

/** One column of a row, after the title. It stays on one line. */
export function ItemCell({
  align: alignProp,
  stacked = false,
  numeric = false,
  width,
  className,
  ...props
}: ItemCellProps) {
  const align = alignProp ?? (numeric ? "end" : "start");
  return (
    <div
      data-slot="item-cell"
      className={cx(
        "flex min-w-0 whitespace-nowrap",
        numeric
          ? "text-label font-normal text-ink tabular-nums"
          : "text-caption text-ink-secondary",
        stacked ? "flex-col gap-0.5" : "items-center gap-2",
        width && widths[width],
        align === "end" &&
          (stacked
            ? "sm:items-end sm:text-right"
            : "sm:justify-end sm:text-right"),
        className,
      )}
      {...props}
    />
  );
}

/**
 * The row's buttons, in the list's last column against its right edge. The
 * main one goes last, as in a dialog's footer, so it ends at the same place in
 * every row whether or not a quieter one sits before it.
 */
export function ItemActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="item-actions"
      className={cx(
        "ml-auto flex shrink-0 items-center justify-end gap-1.5 sm:-col-end-1 sm:ml-0",
        className,
      )}
      {...props}
    />
  );
}
