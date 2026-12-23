import { cx } from "../lib/cx";

export interface ToolbarProps extends React.ComponentProps<"div"> {
  /** The view's buttons, held at the far end of the row. Main one last. */
  actions?: React.ReactNode;
}

/**
 * The row of controls above a list: search, then filters, then the view's
 * buttons at the far end, all at the default size so they share one height.
 * The search box shrinks before anything wraps, so no filter sits alone below.
 */
export function Toolbar({
  actions,
  className,
  children,
  ...props
}: ToolbarProps) {
  return (
    <div
      data-slot="toolbar"
      className={cx("flex flex-wrap items-center gap-x-3 gap-y-2", className)}
      {...props}
    >
      <div
        className={cx(
          "flex min-w-0 flex-1 flex-wrap items-center gap-2",
          // The search field is the one control that can shrink.
          // It starts from its smallest width and grows, because a wrapping row
          // moves a control to the next line before it shrinks one.
          "[&>[data-slot=search]]:max-w-64 [&>[data-slot=search]]:min-w-36 [&>[data-slot=search]]:grow [&>[data-slot=search]]:basis-36",
        )}
      >
        {children}
      </div>
      {actions ? (
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
