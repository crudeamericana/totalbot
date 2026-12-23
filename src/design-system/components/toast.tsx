"use client";

import { OverlayHost } from "@ui-sdk/react/overlays";
import {
  Toast as BaseToast,
  ToastAction as BaseToastAction,
  ToastClose as BaseToastClose,
  ToastDescription as BaseToastDescription,
  ToastTitle as BaseToastTitle,
} from "@ui-sdk/react/toast";
import {
  IconCircleCheck,
  IconCircleWarning,
  IconTriangleWarning,
  IconXmark,
} from "~/design-system/icons";
import { useEffect, useState } from "react";
import { cx } from "../lib/cx";
import { popupSurface } from "../lib/recipes";
import { setDefaultToastTimeout } from "../lib/toast";
import { Button, IconButton } from "./button";
import { Spinner } from "./spinner";

const icons: Partial<Record<string, React.ReactNode>> = {
  success: <IconCircleCheck className="text-positive-ink" aria-hidden />,
  error: <IconCircleWarning className="text-critical-ink" aria-hidden />,
  warning: <IconTriangleWarning className="text-caution-ink" aria-hidden />,
  loading: <Spinner size="md" label={null} className="text-ink-tertiary" />,
};

type ToastData = Parameters<
  NonNullable<
    NonNullable<React.ComponentProps<typeof OverlayHost>["toast"]>["children"]
  >
>[0];

function renderToast(item: ToastData) {
  const icon = icons[item.type];
  return (
    <BaseToast
      className={cx(
        popupSurface,
        "group/toast shadow-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid",
        // Geometry of the stack, from the UI SDK variables on each toast.
        "[--gap:0.5rem] [--height:var(--toast-front-height,var(--toast-height))] [--peek:0.5rem] [--scale:calc(max(0,1-(var(--toast-index)*0.06)))] [--shrink:calc(1-var(--scale))]",
        "[--swipe-x:var(--toast-swipe-x,0px)] [--swipe-y:var(--toast-swipe-y,0px)]",
        "[--offset-y:calc(var(--toast-offset,0px)*-1+calc(var(--toast-index)*var(--gap)*-1)+var(--swipe-y))]",
        "absolute right-0 bottom-0 left-auto z-[calc(1000-var(--toast-index))] h-(--height) w-full origin-bottom select-none",
        "transition-[transform,opacity,height] duration-[400ms] ease-soft data-swiping:duration-0",
        // Collapsed: later toasts peek out from behind the newest.
        "[transform:translateX(var(--swipe-x))_translateY(calc(var(--swipe-y)-(var(--toast-index)*var(--peek))-(var(--shrink)*var(--height))))_scale(var(--scale))]",
        // Expanded on hover or focus: a list with gaps.
        "data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--swipe-x))_translateY(var(--offset-y))]",
        // Bridges the gap between toasts so the stack stays hovered.
        "after:absolute after:top-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        "data-ending-style:opacity-0 data-starting-style:[transform:translateY(150%)] data-starting-style:opacity-0",
        "[&[data-ending-style]:not([data-swipe-direction])]:[transform:translateY(150%)]",
        "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--swipe-y)+150%))] data-expanded:data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--swipe-y)+150%))]",
        "data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--swipe-x)+150%))_translateY(var(--offset-y))] data-expanded:data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--swipe-x)+150%))_translateY(var(--offset-y))]",
      )}
    >
      {/* Toasts behind the newest show as blank cards until the stack expands. */}
      <div className="flex items-start gap-2.5 overflow-hidden py-2.5 pr-2 pl-3 transition-opacity duration-200 group-[:not([data-front],[data-expanded])]/toast:opacity-0 [&_svg]:shrink-0">
        {icon ? (
          <span className="flex h-6 items-center [&_svg]:size-4">{icon}</span>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-[3px]">
          <BaseToastTitle className="text-label text-ink" />
          <BaseToastDescription className="text-label font-normal text-pretty text-ink-secondary" />
        </div>
        {item.action ? <BaseToastAction render={<Button size="xs" />} /> : null}
        <BaseToastClose
          render={
            <IconButton aria-label="Dismiss" size="xs">
              <IconXmark />
            </IconButton>
          }
        />
      </div>
    </BaseToast>
  );
}

// Every Toaster shows the same queue, so two mounted at once would
// each draw every toast. Only the first to mount renders; the next takes
// over when it unmounts.
const mounted: symbol[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function useIsFirstToaster() {
  const [first, setFirst] = useState(false);
  useEffect(() => {
    const token = Symbol("toaster");
    const sync = () => setFirst(mounted[0] === token);
    mounted.push(token);
    listeners.add(sync);
    notify();
    return () => {
      mounted.splice(mounted.indexOf(token), 1);
      listeners.delete(sync);
      notify();
    };
  }, []);
  return first;
}

export interface ToasterProps {
  /** How many toasts show at once. Older ones wait behind the stack. */
  limit?: number;
  /** Default milliseconds before a toast dismisses itself. */
  timeout?: number;
  /** Extra classes for the viewport, for example to move it clear of a bar. */
  className?: string;
}

/**
 * Draws the toasts queued with `toast()`, stacked at the bottom right. Mount
 * it once, at the root of the app.
 */
export function Toaster({
  limit = 3,
  timeout = 5000,
  className,
}: ToasterProps) {
  const first = useIsFirstToaster();
  useEffect(() => {
    if (first) setDefaultToastTimeout(timeout);
  }, [first, timeout]);
  if (!first) return null;
  return (
    <OverlayHost
      toast={{
        side: "bottom",
        align: "end",
        maxVisible: limit,
        className: cx(
          "fixed top-auto right-4 bottom-4 mx-auto w-[calc(100vw-2rem)] outline-none sm:right-6 sm:bottom-6 sm:w-[360px]",
          className,
        ),
        children: renderToast,
      }}
    />
  );
}
