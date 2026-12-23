import { cva, type VariantProps } from "class-variance-authority";
import { cx } from "../lib/cx";

const badge = cva(
  // A pill, where everything you can press is square: the shape says label, not
  // control. Relief and sheen give it slight physical presence: a lit top edge,
  // a shaded bottom edge, a hairline of shadow underneath.
  "shadow-relief inline-flex shrink-0 items-center align-middle rounded-full border bg-(image:--ds-sheen) font-medium whitespace-nowrap tabular-nums [&_svg]:shrink-0",
  {
    variants: {
      tone: {
        // A plain chip in the surface colour, edged by a line.
        neutral: "border-line-strong bg-surface text-ink-secondary",
        // A quiet grey fill, for counts and attributes that should recede.
        subtle: "border-line bg-wash text-ink-secondary",
        action: "border-action-line bg-action-wash text-action-ink",
        positive: "border-positive-line bg-positive-wash text-positive-ink",
        caution: "border-caution-line bg-caution-wash text-caution-ink",
        critical: "border-critical-line bg-critical-wash text-critical-ink",
        violet: "border-violet-line bg-violet-wash text-violet-ink",
        teal: "border-teal-line bg-teal-wash text-teal-ink",
      },
      size: {
        sm: "h-4.5 gap-1 px-1.5 text-[11px] leading-none [&_svg]:size-3",
        md: "text-caption h-5.5 gap-1 px-2 [&_svg]:-ml-0.5 [&_svg]:size-3.5",
        lg: "text-label h-6.5 gap-1.5 px-2.5 [&_svg]:-ml-0.5 [&_svg]:size-4",
      },
    },
    defaultVariants: { tone: "neutral", size: "md" },
  },
);

const dots = {
  neutral: "bg-ink-tertiary",
  subtle: "bg-ink-tertiary",
  action: "bg-action-ink",
  positive: "bg-positive",
  caution: "bg-caution",
  critical: "bg-critical",
  violet: "bg-violet",
  teal: "bg-teal",
} as const;

export interface BadgeProps
  extends React.ComponentProps<"span">, VariantProps<typeof badge> {
  /** Leading status dot in the tone's solid colour. */
  dot?: boolean;
}

/** A short, static label for status, category or count. Not interactive. */
export function Badge({
  tone,
  size,
  dot = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span className={cx(badge({ tone, size }), className)} {...props}>
      {dot ? (
        <span
          aria-hidden
          className={cx(
            "size-1.5 shrink-0 rounded-full",
            dots[tone ?? "neutral"],
          )}
        />
      ) : null}
      {children}
    </span>
  );
}
