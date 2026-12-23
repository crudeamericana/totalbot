import {
  ArrowDown,
  ArrowUp,
  Blocks,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CloudOff,
  Copy,
  Ellipsis,
  ExternalLink,
  Info,
  LogOut,
  MessageSquare,
  Pen,
  Plus,
  Repeat,
  Reply,
  Search,
  Settings,
  Square,
  Star,
  Terminal,
  Trash2,
  TriangleAlert,
  X,
  Zap,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";
import { createElement, forwardRef } from "react";

// Import icons from here, never `lucide-react`, so one idea has one picture.
// Lucide's 2px stroke on a 24px grid, drawn at 18px, matches the 1.5px stroke
// of the 18px set these slots were designed for; parents resize with `[&_svg]:size-*`.
const ICON_SIZE = 18;
const ICON_STROKE = 2;

type Variant = "outline" | "fill" | "solid";

// `fill` is a tinted fill for the current item in navigation, so inner detail
// (a check, a door) stays visible; `solid` fills the shape completely.
const variantProps: Record<Variant, Partial<LucideProps>> = {
  outline: {},
  fill: { fill: "currentColor", fillOpacity: 0.2 },
  solid: { fill: "currentColor" },
};

function icon(Base: LucideIcon, variant: Variant = "outline") {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(
    function Icon(props, ref) {
      return createElement(Base, {
        size: ICON_SIZE,
        strokeWidth: ICON_STROKE,
        "aria-hidden": true,
        ...variantProps[variant],
        ...props,
        ref,
      });
    },
  );
  Icon.displayName = Base.displayName;
  return Icon;
}

// Add icons from https://lucide.dev/icons, one line each.
export const IconArrowDown = icon(ArrowDown);
export const IconArrowUp = icon(ArrowUp);
export const IconBlocks = icon(Blocks);
export const IconBoltOutline = icon(Zap);
export const IconChatBubble = icon(MessageSquare);
export const IconCheck = icon(Check);
export const IconChevronDown = icon(ChevronDown);
export const IconChevronRight = icon(ChevronRight);
export const IconCircleCheck = icon(CircleCheck);
export const IconCircleInfo = icon(Info);
export const IconCircleWarning = icon(CircleAlert);
export const IconCloudSlash = icon(CloudOff);
export const IconCopy = icon(Copy);
export const IconDots = icon(Ellipsis);
export const IconExternalLink = icon(ExternalLink);
export const IconGear = icon(Settings);
export const IconLogout = icon(LogOut);
export const IconPen = icon(Pen);
export const IconPlus = icon(Plus);
export const IconRepeat = icon(Repeat);
export const IconReply = icon(Reply);
export const IconSearch = icon(Search);
export const IconStop = icon(Square);
export const IconTerminal = icon(Terminal);
export const IconTrash = icon(Trash2);
export const IconTriangleWarning = icon(TriangleAlert);
export const IconXmark = icon(X);

/**
 * Filled counterparts, for one job only: the icon of the current item in
 * primary navigation (the rail). Everywhere else, outline.
 */
export const IconBlocksFill = icon(Blocks, "fill");
// The main bot's mark on its rail mascot: always filled.
export const IconStarSolid = icon(Star, "solid");
