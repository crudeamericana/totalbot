"use client";

import {
  ScrollArea as BaseScrollArea,
  ScrollAreaContent as BaseScrollAreaContent,
  ScrollAreaCorner as BaseScrollAreaCorner,
  ScrollAreaScrollbar as BaseScrollAreaScrollbar,
  ScrollAreaThumb as BaseScrollAreaThumb,
  ScrollAreaViewport as BaseScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import { cx } from "../lib/cx";

// The overflow distances live on the root and are not inherited, so the
// viewport, which draws the fade, takes them from it explicitly.
const FADE_Y =
  "[--scroll-area-overflow-y-start:inherit] [--scroll-area-overflow-y-end:inherit] [mask-image:linear-gradient(to_bottom,transparent_0,black_min(24px,var(--scroll-area-overflow-y-start)),black_calc(100%_-_min(24px,var(--scroll-area-overflow-y-end,24px))),transparent_100%)]";
const FADE_X =
  "[--scroll-area-overflow-x-start:inherit] [--scroll-area-overflow-x-end:inherit] [mask-image:linear-gradient(to_right,transparent_0,black_min(24px,var(--scroll-area-overflow-x-start)),black_calc(100%_-_min(24px,var(--scroll-area-overflow-x-end,24px))),transparent_100%)]";

const scrollbar = cx(
  "pointer-events-none z-1 flex touch-none p-px opacity-0 select-none",
  "ease-snap transition-opacity duration-150",
  "data-hovering:pointer-events-auto data-hovering:opacity-100",
  "data-scrolling:pointer-events-auto data-scrolling:opacity-100 data-scrolling:duration-0",
  "data-[orientation=vertical]:w-2 data-[orientation=horizontal]:h-2 data-[orientation=horizontal]:flex-col",
);

const thumb = cx(
  "bg-ink-disabled rounded-control ease-snap transition-colors duration-100",
  "hover:bg-ink-tertiary active:bg-ink-tertiary",
  "data-[orientation=vertical]:w-full data-[orientation=horizontal]:h-full",
);

export interface ScrollAreaProps extends Omit<
  React.ComponentProps<typeof BaseScrollArea>,
  "className" | "children" | "style"
> {
  children?: React.ReactNode;
  style?: React.CSSProperties;
  /** Classes for the outer box. Set the height or max height here. */
  className?: string;
  /** Which scrollbars to show. */
  orientation?: "vertical" | "horizontal" | "both";
  /**
   * Fades content out at an edge while there is more to scroll in that
   * direction. Applies to the scrolling axis; ignored for `both`.
   */
  fade?: boolean;
  /** Classes for the scrolling viewport, for example padding. */
  viewportClassName?: string;
  /** The scrolling element, for behavior that follows its scroll position, such as sticking to the bottom. */
  viewportRef?: React.Ref<HTMLDivElement>;
  /** Ignored: an edge counts as reached within a pixel. */
  overflowEdgeThreshold?: number;
}

/**
 * A scrollable region with a thin scrollbar that appears on hover and while
 * scrolling. Scrolling itself stays native. Give the root a height.
 */
export function ScrollArea({
  orientation = "vertical",
  fade = false,
  className,
  viewportClassName,
  viewportRef,
  overflowEdgeThreshold: _overflowEdgeThreshold,
  children,
  ...props
}: ScrollAreaProps) {
  const vertical = orientation !== "horizontal";
  const horizontal = orientation !== "vertical";
  return (
    <BaseScrollArea
      className={cx(
        // The viewport is the focusable part; the ring is drawn here so the
        // edge fade does not mask it.
        "relative flex min-h-0 flex-col outline-focus has-[>:first-child:focus-visible]:outline-2 has-[>:first-child:focus-visible]:-outline-offset-2",
        className,
      )}
      {...props}
    >
      <BaseScrollAreaViewport
        ref={viewportRef}
        className={cx(
          "size-full min-h-0 flex-1 overscroll-contain rounded-[inherit] outline-none",
          fade && orientation === "vertical" && FADE_Y,
          fade && orientation === "horizontal" && FADE_X,
          viewportClassName,
        )}
      >
        <BaseScrollAreaContent className={horizontal ? "min-w-fit" : undefined}>
          {children}
        </BaseScrollAreaContent>
      </BaseScrollAreaViewport>
      {vertical ? (
        <BaseScrollAreaScrollbar orientation="vertical" className={scrollbar}>
          <BaseScrollAreaThumb className={thumb} />
        </BaseScrollAreaScrollbar>
      ) : null}
      {horizontal ? (
        <BaseScrollAreaScrollbar orientation="horizontal" className={scrollbar}>
          <BaseScrollAreaThumb className={thumb} />
        </BaseScrollAreaScrollbar>
      ) : null}
      {orientation === "both" ? <BaseScrollAreaCorner /> : null}
    </BaseScrollArea>
  );
}
