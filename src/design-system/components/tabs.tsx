"use client";

import {
  Tabs as BaseTabs,
  TabsIndicator as BaseTabsIndicator,
  TabsList as BaseTabsList,
  TabsPanel as BaseTabsPanel,
  TabsTab as BaseTabsTab,
} from "@ui-sdk/react/tabs";
import { createContext, useContext } from "react";
import { cx } from "../lib/cx";

type TabsVariant = "underline" | "segmented";
const VariantContext = createContext<TabsVariant>("underline");

export interface TabsProps extends Omit<
  React.ComponentProps<typeof BaseTabs>,
  "className" | "children" | "style"
> {
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}

/**
 * Switches between views of the same subject without leaving the page.
 * Arrow keys move focus between tabs and Enter or Space activates one; pass
 * `activation="automatic"` to activate a tab as soon as it is focused.
 */
export function Tabs({
  activation = "manual",
  className,
  ...props
}: TabsProps) {
  return (
    <BaseTabs
      activation={activation}
      className={cx("flex flex-col", className)}
      {...props}
    />
  );
}

export interface TabsListProps extends Omit<
  React.ComponentProps<typeof BaseTabsList>,
  "className" | "children" | "style"
> {
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  /**
   * `underline` for page-level sections; `segmented` for a compact switch
   * between a few short options.
   */
  variant?: TabsVariant;
  /** Ignored: set `activation` on `Tabs`. */
  activateOnFocus?: boolean;
  /** Ignored: set `loop` on `Tabs`. */
  loopFocus?: boolean;
}

/** The row of tabs. Draws the moving indicator for the active one. */
export function TabsList({
  variant = "underline",
  className,
  children,
  activateOnFocus: _activateOnFocus,
  loopFocus: _loopFocus,
  ...props
}: TabsListProps) {
  return (
    <VariantContext.Provider value={variant}>
      <BaseTabsList
        className={cx(
          "relative z-0 flex",
          variant === "underline" && "gap-5 border-b border-line",
          variant === "segmented" &&
            "inline-flex gap-0.5 self-start rounded-control bg-wash p-0.5",
          className,
        )}
        {...props}
      >
        {children}
        <BaseTabsIndicator
          className={cx(
            "absolute left-0 w-(--active-tab-width) translate-x-(--active-tab-left) transition-[translate,width] duration-200 ease-soft",
            // The first placement is not a move, so it does not animate.
            "data-[activation-direction=none]:transition-none",
            variant === "underline" && "-bottom-px h-px bg-ink",
            variant === "segmented" &&
              "top-1/2 -z-1 h-(--active-tab-height) -translate-y-1/2 rounded-inner border border-line bg-surface shadow-low",
          )}
        />
      </BaseTabsList>
    </VariantContext.Provider>
  );
}

export interface TabProps extends Omit<
  React.ComponentProps<typeof BaseTabsTab>,
  "className" | "children" | "style"
> {
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}

/** One tab. Its `value` pairs it with the TabsPanel of the same value. */
export function Tab({ className, ...props }: TabProps) {
  const variant = useContext(VariantContext);
  return (
    <BaseTabsTab
      className={cx(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 text-label whitespace-nowrap text-ink-secondary focus-ring transition-colors duration-100 select-none",
        "hover:text-ink data-disabled:cursor-not-allowed data-disabled:text-ink-disabled data-selected:text-ink",
        "[&_svg]:size-4 [&_svg]:shrink-0",
        variant === "underline" && "h-9",
        variant === "segmented" && "h-7 rounded-inner px-2.5",
        className,
      )}
      {...props}
    />
  );
}

export interface TabsPanelProps extends Omit<
  React.ComponentProps<typeof BaseTabsPanel>,
  "className" | "children" | "style"
> {
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}

/** The content shown while the tab with the same `value` is active. */
export function TabsPanel({ className, ...props }: TabsPanelProps) {
  return <BaseTabsPanel className={cx("focus-ring", className)} {...props} />;
}
