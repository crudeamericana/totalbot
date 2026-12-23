"use client";

import {
  Tooltip as BaseTooltip,
  TooltipContent as BaseTooltipContent,
  TooltipTrigger as BaseTooltipTrigger,
  type TooltipProps as BaseTooltipProps,
} from "@ui-sdk/react/tooltip";
import { createContext, useContext, useMemo } from "react";
import { cx } from "../lib/cx";

type ContentProps = React.ComponentProps<typeof BaseTooltipContent>;

const DelayContext = createContext<{ delay: number; closeDelay: number }>({
  delay: 400,
  closeDelay: 0,
});

/**
 * Sets the open delay for the tooltips inside it. Tooltips already share
 * their timing without it: once one has opened, moving to a neighbour shows
 * the next at once. Mount it to change the delay for a region.
 */
export function TooltipProvider({
  delay = 400,
  closeDelay = 0,
  children,
}: {
  /** How long the pointer rests on a trigger before its tooltip opens, in ms. */
  delay?: number;
  /** How long a tooltip stays after the pointer leaves, in ms. */
  closeDelay?: number;
  children?: React.ReactNode;
}) {
  const timing = useMemo(() => ({ delay, closeDelay }), [delay, closeDelay]);
  return <DelayContext value={timing}>{children}</DelayContext>;
}

export interface TooltipProps extends Omit<BaseTooltipProps, "children"> {
  /** The hint. Keep it to a few words; it is not announced reliably. */
  content: React.ReactNode;
  /** The element the hint describes. Must accept a ref and DOM props. */
  children: React.ReactElement<Record<string, unknown>>;
  side?: ContentProps["side"];
  align?: ContentProps["align"];
  /** Gap between trigger and tooltip, in px. */
  sideOffset?: number;
  className?: string;
}

/**
 * A short label for a control on hover or keyboard focus. Never the only way
 * to learn something: touch users do not see it.
 */
export function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
  sideOffset = 6,
  className,
  ...props
}: TooltipProps) {
  const shared = useContext(DelayContext);
  return (
    <BaseTooltip delay={shared.delay} closeDelay={shared.closeDelay} {...props}>
      <BaseTooltipTrigger render={children} />
      <BaseTooltipContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        className={cx(
          "max-w-64 origin-(--transform-origin) items-center gap-2 rounded-control bg-inverse px-2 py-1 font-sans text-caption font-medium text-ink-inverse shadow-medium data-open:flex",
          "transition-[opacity,scale] duration-150 ease-soft",
          "data-closed:scale-95 data-closed:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
          "data-instant:duration-0",
          className,
        )}
      >
        {content}
      </BaseTooltipContent>
    </BaseTooltip>
  );
}
