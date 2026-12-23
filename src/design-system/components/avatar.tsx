"use client";

import {
  Avatar as BaseAvatar,
  AvatarFallback as BaseAvatarFallback,
  AvatarImage as BaseAvatarImage,
} from "@ui-sdk/react/avatar";
import { cx } from "../lib/cx";

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";
type AvatarShape = "circle" | "square";

const sizes: Record<AvatarSize, string> = {
  xs: "size-5",
  sm: "size-6",
  md: "size-8",
  lg: "size-10",
  xl: "size-14",
};

/**
 * Letter and outline of the fallback at each size. The two small sizes are
 * tuned by hand: heavier letters at a whole pixel size and no outline, because
 * a 1px ring is a tenth of a 20px tile and leaves the letter no room.
 */
const fallbacks: Record<AvatarSize, string> = {
  xs: "text-[11px] leading-none font-semibold",
  sm: "text-[11px] leading-none font-semibold tracking-[-0.02em]",
  md: "text-caption font-medium inset-ring",
  lg: "text-label font-medium inset-ring",
  xl: "text-heading font-medium inset-ring",
};

const tones = {
  neutral: "bg-wash-strong text-ink-secondary inset-ring-line-strong",
  action: "bg-action-wash text-action-ink inset-ring-action-line",
  violet: "bg-violet-wash text-violet-ink inset-ring-violet-line",
  teal: "bg-teal-wash text-teal-ink inset-ring-teal-line",
  positive: "bg-positive-wash text-positive-ink inset-ring-positive-line",
  caution: "bg-caution-wash text-caution-ink inset-ring-caution-line",
} as const;

// An icon stands on its own, with no tile: it takes the tone as its colour
// and nearly fills the avatar's box, so it lines up with avatars beside it.
const icons: Record<AvatarSize, string> = {
  xs: "[&_svg]:size-4",
  sm: "[&_svg]:size-4.5",
  md: "[&_svg]:size-6",
  lg: "[&_svg]:size-7",
  xl: "[&_svg]:size-10",
};

const iconTones = {
  neutral: "text-ink-secondary",
  action: "text-action-ink",
  violet: "text-violet-ink",
  teal: "text-teal-ink",
  positive: "text-positive-ink",
  caution: "text-caution-ink",
} as const;

export type AvatarTone = keyof typeof tones;

// The tones a name can be given, in the order the hash picks from.
const hashed = [
  "action",
  "violet",
  "teal",
  "positive",
  "caution",
] as const satisfies readonly AvatarTone[];

function toneFor(name: string): AvatarTone {
  const hash = [...name].reduce(
    (sum, char) => (sum * 31 + (char.codePointAt(0) ?? 0)) >>> 0,
    0,
  );
  return hashed[hash % hashed.length] ?? hashed[0];
}

function initialsOf(name: string, max: number) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).slice(0, max).toUpperCase();
}

export interface AvatarProps extends Omit<
  React.ComponentProps<typeof BaseAvatar>,
  "className" | "children" | "style"
> {
  className?: string;
  style?: React.CSSProperties;
  /**
   * Who or what this is. Used as the image's alt text, for the initials, and
   * to pick the fallback colour, so the same name always gets the same one.
   */
  name: string;
  /** Image URL. The initials show while it loads and if it fails. */
  src?: string | null;
  /** Diameter: 20, 24, 32, 40 or 56px. */
  size?: AvatarSize;
  /** `circle` for a person, `square` for a team or organization. */
  shape?: AvatarShape;
  /**
   * An icon shown instead of initials, for a team, project or anything else
   * that picks its own mark. It is drawn bare, with no tile behind it, and
   * the avatar sizes it. A picture still wins.
   */
  icon?: React.ReactNode;
  /** The color of the tile or icon. Defaults to one derived from the name. */
  tone?: AvatarTone;
}

/** A picture or initials standing in for a person, team or organization. */
export function Avatar({
  name,
  src,
  size = "md",
  shape = "circle",
  icon,
  tone,
  className,
  ...props
}: AvatarProps) {
  return (
    <BaseAvatar
      className={cx(
        "relative inline-flex shrink-0 overflow-hidden align-middle select-none",
        // A bare icon has nothing to hide behind it.
        !icon && "bg-surface",
        shape === "circle" ? "rounded-full" : "rounded-control",
        sizes[size],
        className,
      )}
      {...props}
    >
      {src ? (
        <BaseAvatarImage
          src={src}
          alt={name}
          className="size-full object-cover"
        />
      ) : null}
      <BaseAvatarFallback
        role="img"
        aria-label={name}
        className={cx(
          "flex size-full items-center justify-center rounded-[inherit] [&_svg]:shrink-0",
          icon
            ? cx(icons[size], iconTones[tone ?? toneFor(name)])
            : cx(fallbacks[size], tones[tone ?? toneFor(name)]),
        )}
      >
        {icon ?? initialsOf(name, size === "xs" ? 1 : 2)}
      </BaseAvatarFallback>
    </BaseAvatar>
  );
}
