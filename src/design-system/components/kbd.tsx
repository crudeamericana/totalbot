import { cx } from "../lib/cx";

export interface KbdProps extends React.ComponentProps<"kbd"> {
  /** `inverse` for use on dark popups such as tooltips. */
  tone?: "default" | "inverse";
}

/** A keyboard key. Put one key in each; group a shortcut with KbdGroup. */
export function Kbd({ tone = "default", className, ...props }: KbdProps) {
  return (
    <kbd
      className={cx(
        "inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-inner border px-1 font-sans text-micro font-medium tabular-nums",
        tone === "default" && "border-line bg-sunken text-ink-secondary",
        tone === "inverse" &&
          "border-transparent bg-[color-mix(in_oklch,var(--ds-ink-inverse)_16%,transparent)] text-ink-inverse",
        className,
      )}
      {...props}
    />
  );
}

/** Lays out the keys of one shortcut, for example ⌘ then K. */
export function KbdGroup({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cx("inline-flex items-center gap-0.5", className)}
      {...props}
    />
  );
}
