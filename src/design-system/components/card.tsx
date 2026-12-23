"use client";

import {
  mergeProps,
  renderElement,
  type RenderProp,
} from "@ui-sdk/react/primitive";
import { cx } from "../lib/cx";

export interface CardProps extends React.ComponentProps<"div"> {
  className?: string;
  /** Replaces the `div`, for example with a link: `render={<Link href="/apps" />}`. */
  render?: RenderProp;
  /**
   * `interactive` makes the whole card one link or button: pass the element
   * to `render`. `flush` removes the content padding so a table or list can
   * run edge to edge.
   */
  variant?: "default" | "interactive" | "flush";
}

/** A bordered surface that groups related content and actions. */
export function Card({
  variant = "default",
  className,
  render,
  ...props
}: CardProps) {
  const card = renderElement(
    "div",
    mergeProps(
      {
        className: cx(
          "group/card rounded-box border-line bg-surface text-body text-ink flex flex-col overflow-hidden border text-left",
          variant === "interactive" &&
            "focus-ring ease-snap hover:border-line-strong hover:shadow-low cursor-pointer transition-[border-color,box-shadow] duration-100",
          className,
        ),
        "data-variant": variant,
      },
      props,
    ),
    render,
  );
  return <>{card}</>;
}

export interface CardHeaderProps extends React.ComponentProps<"div"> {
  /** A control aligned to the right of the title: a button, menu or badge. */
  action?: React.ReactNode;
}

/** Title and description, with an optional action on the right. */
export function CardHeader({
  action,
  className,
  children,
  ...props
}: CardHeaderProps) {
  return (
    <div
      data-slot="card-header"
      className={cx(
        "flex items-start gap-4 p-4",
        "group-data-[variant=flush]/card:border-b group-data-[variant=flush]/card:border-line",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">{children}</div>
      {action ? (
        // Pulled up so a 28px control centres on the 20px title line.
        <div className="-my-1 flex shrink-0 items-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}

/** The card's name. Renders an `h3`. */
export function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return (
    <h3
      className={cx("truncate text-body font-medium text-ink", className)}
      {...props}
    />
  );
}

/** One or two lines under the title. */
export function CardDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      className={cx(
        "text-label font-normal text-pretty text-ink-secondary",
        className,
      )}
      {...props}
    />
  );
}

/** The body. Padded, except inside a `flush` card. */
export function CardContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cx(
        "min-w-0 p-4 group-data-[variant=flush]/card:p-0 [[data-slot=card-header]+&]:pt-0",
        className,
      )}
      {...props}
    />
  );
}
