"use client";

import {
  Menu as BaseMenu,
  MenuContent as BaseMenuContent,
  MenuItem as BaseMenuItem,
  MenuSeparator as BaseMenuSeparator,
  MenuTrigger as BaseMenuTrigger,
} from "@ui-sdk/react/menu";
import { renderElement } from "@ui-sdk/react/primitive";
import { cx } from "../lib/cx";
import { menuItem, menuPopup, menuSeparator } from "../lib/recipes";
import { Kbd, KbdGroup } from "./kbd";

/** A part's props with `className`, `style` and `children` as plain values. */
type Plain<Props> = Omit<Props, "className" | "style" | "children"> & {
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
};

const criticalRow =
  "text-critical-ink data-highlighted:bg-critical-wash [&_svg]:text-critical-ink";

/** A list of actions or options opened from a button. Holds open state. */
export const DropdownMenu = BaseMenu;

export type DropdownMenuTriggerProps = React.ComponentProps<
  typeof BaseMenuTrigger
>;

/**
 * The button that opens the menu. Pass a Button with `render`. While its menu
 * is open it carries both `data-open` and `data-popup-open`.
 */
export function DropdownMenuTrigger({
  render,
  ...props
}: DropdownMenuTriggerProps) {
  return (
    <BaseMenuTrigger
      {...props}
      render={(partProps, state) =>
        renderElement(
          "button",
          { ...partProps, "data-popup-open": state.open ? "" : undefined },
          render,
          state,
        )
      }
    />
  );
}

type ContentProps = React.ComponentProps<typeof BaseMenuContent>;

export interface DropdownMenuContentProps extends Plain<ContentProps> {
  /** Which side of the trigger the menu opens on. Flips when there is no room. */
  side?: ContentProps["side"];
  /** How the menu lines up with the trigger along that side. */
  align?: ContentProps["align"];
  /** Gap between trigger and menu, in px. */
  sideOffset?: number;
  /** Shift along the alignment axis, in px. */
  alignOffset?: number;
}

/** The menu popup, shown in the top layer and positioned against the trigger. */
export function DropdownMenuContent({
  side = "bottom",
  align = "start",
  sideOffset = 4,
  collisionPadding = 8,
  className,
  ...props
}: DropdownMenuContentProps) {
  return (
    <BaseMenuContent
      side={side}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cx(menuPopup, className)}
      {...props}
    />
  );
}

/** The keys of a row's shortcut, pushed to the trailing edge. */
function Shortcut({ keys }: { keys: string | string[] }) {
  const list = Array.isArray(keys) ? keys : [keys];
  return (
    <KbdGroup className="ml-auto pl-4">
      {list.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </KbdGroup>
  );
}

/** Rows take `closeOnClick` and UI SDK's name for it, `closeOnSelect`. */
function closes(closeOnClick?: boolean, closeOnSelect?: boolean) {
  return closeOnSelect ?? closeOnClick;
}

export interface DropdownMenuItemProps extends Plain<
  Omit<React.ComponentProps<typeof BaseMenuItem>, "shortcut" | "onClick">
> {
  /** Runs when the row is chosen, by pointer or keyboard, with the menu's select event. */
  onClick?: (event: Event) => void;
  /** Icon before the label. The row sizes it. */
  icon?: React.ReactNode;
  /** Keyboard shortcut shown at the trailing edge: one key, or one per array entry. */
  shortcut?: string | string[];
  /** `critical` for rows that destroy something. Keep them last, after a separator. */
  tone?: "default" | "critical";
  /** Set to false to keep the menu open after the row runs. */
  closeOnClick?: boolean;
}

/** A row that runs an action and closes the menu. */
export function DropdownMenuItem({
  icon,
  shortcut,
  tone = "default",
  closeOnClick,
  closeOnSelect,
  onClick,
  onSelect,
  className,
  children,
  ...props
}: DropdownMenuItemProps) {
  return (
    <BaseMenuItem
      className={cx(menuItem, tone === "critical" && criticalRow, className)}
      closeOnSelect={closes(closeOnClick, closeOnSelect)}
      // The menu runs a row through `onSelect` for the pointer and the
      // keyboard alike, so `onClick` is routed there instead of the DOM. Its
      // result is dropped: a returned Promise would hold the menu open.
      onSelect={
        onClick || onSelect
          ? (event, details) => {
              onClick?.(event);
              if (!event.defaultPrevented) return onSelect?.(event, details);
            }
          : undefined
      }
      {...props}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut ? <Shortcut keys={shortcut} /> : null}
    </BaseMenuItem>
  );
}

export type DropdownMenuSeparatorProps = Plain<
  React.ComponentProps<typeof BaseMenuSeparator>
>;

/** A line between groups of rows. */
export function DropdownMenuSeparator({
  className,
  ...props
}: DropdownMenuSeparatorProps) {
  return (
    <BaseMenuSeparator className={cx(menuSeparator, className)} {...props} />
  );
}
