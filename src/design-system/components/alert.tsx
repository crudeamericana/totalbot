import { cva, type VariantProps } from "class-variance-authority";
import {
  IconCircleCheck,
  IconCircleInfo,
  IconCircleWarning,
  IconTriangleWarning,
  IconXmark,
} from "~/design-system/icons";
import { cx } from "../lib/cx";
import { IconButton } from "./button";

const alert = cva(
  "rounded-box text-ink flex items-start gap-3 border py-3 pr-3 pl-4",
  {
    variants: {
      tone: {
        neutral:
          "border-line bg-sunken [&>[data-slot=icon]]:text-ink-secondary",
        action:
          "border-action-line bg-action-wash [&>[data-slot=icon]]:text-action-ink",
        positive:
          "border-positive-line bg-positive-wash [&>[data-slot=icon]]:text-positive-ink",
        caution:
          "border-caution-line bg-caution-wash [&>[data-slot=icon]]:text-caution-ink",
        critical:
          "border-critical-line bg-critical-wash [&>[data-slot=icon]]:text-critical-ink",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

const icons = {
  neutral: IconCircleInfo,
  action: IconCircleInfo,
  positive: IconCircleCheck,
  caution: IconTriangleWarning,
  critical: IconCircleWarning,
} as const;

export interface AlertProps
  extends
    Omit<React.ComponentProps<"div">, "title">,
    VariantProps<typeof alert> {
  /** The message in a few words. Optional when the description says it all. */
  title?: React.ReactNode;
  /** Replaces the tone's icon. Pass `null` to show none. */
  icon?: React.ReactNode;
  /** Buttons shown under the text. Use `size="sm"`. */
  actions?: React.ReactNode;
  /** Shows a dismiss button and is called when it is pressed. */
  onDismiss?: () => void;
  /** Accessible name of the dismiss button. */
  dismissLabel?: string;
}

/**
 * An inline message about the page or a section of it. `critical` and
 * `caution` interrupt screen readers; the other tones are announced politely.
 * The description goes in `children`.
 */
export function Alert({
  tone,
  title,
  icon,
  actions,
  onDismiss,
  dismissLabel = "Dismiss",
  className,
  children,
  ...props
}: AlertProps) {
  const resolved = tone ?? "neutral";
  const Icon = icons[resolved];
  const assertive = resolved === "critical" || resolved === "caution";

  return (
    <div
      role={assertive ? "alert" : "status"}
      className={cx(alert({ tone }), className)}
      {...props}
    >
      {icon === null ? null : (
        // 16px icon on an 18px first line.
        <span
          data-slot="icon"
          aria-hidden
          className="mt-px flex shrink-0 [&_svg]:size-4"
        >
          {icon ?? <Icon />}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-label">
        {title ? <div className="font-medium text-ink">{title}</div> : null}
        {children ? (
          <div className="font-normal text-pretty text-ink-secondary">
            {children}
          </div>
        ) : null}
        {actions ? (
          <div className="mt-2.5 mb-0.5 flex flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
      {onDismiss ? (
        <IconButton
          size="xs"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className="-my-0.5 hover:bg-[color-mix(in_oklch,var(--ds-ink)_8%,transparent)]"
        >
          <IconXmark />
        </IconButton>
      ) : null}
    </div>
  );
}
