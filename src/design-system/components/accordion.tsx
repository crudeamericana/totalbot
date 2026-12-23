"use client";

import {
  Accordion as BaseAccordion,
  AccordionHeader as BaseAccordionHeader,
  AccordionItem as BaseAccordionItem,
  AccordionPanel as BaseAccordionPanel,
  AccordionTrigger as BaseAccordionTrigger,
} from "@ui-sdk/react/accordion";
import { IconChevronDown } from "~/design-system/icons";
import { createContext, useContext } from "react";
import { cx } from "../lib/cx";

type AccordionVariant = "divided" | "contained";
const VariantContext = createContext<AccordionVariant>("divided");

export interface AccordionProps extends Omit<
  React.ComponentProps<typeof BaseAccordion>,
  "className" | "children" | "style"
> {
  children?: React.ReactNode;
  style?: React.CSSProperties;
  className?: string;
  /**
   * `divided` separates rows with a line and sits directly on the page;
   * `contained` puts the stack in its own bordered surface.
   */
  variant?: AccordionVariant;
}

/** A stack of headings that each reveal a panel. One open at a time unless `multiple`. */
export function Accordion({
  variant = "divided",
  className,
  ...props
}: AccordionProps) {
  return (
    <VariantContext.Provider value={variant}>
      <BaseAccordion
        className={cx(
          "flex w-full flex-col text-ink",
          variant === "contained" &&
            "overflow-hidden rounded-box border border-line bg-surface",
          className,
        )}
        {...props}
      />
    </VariantContext.Provider>
  );
}

export interface AccordionItemProps extends Omit<
  React.ComponentProps<typeof BaseAccordionItem>,
  "className" | "children" | "style"
> {
  children?: React.ReactNode;
  style?: React.CSSProperties;
  className?: string;
}

/** One heading and its panel. Give it a `value` to open it by default or control it. */
export function AccordionItem({ className, ...props }: AccordionItemProps) {
  return (
    <BaseAccordionItem
      className={cx("border-b border-line last:border-b-0", className)}
      {...props}
    />
  );
}

export interface AccordionTriggerProps extends Omit<
  React.ComponentProps<typeof BaseAccordionTrigger>,
  "className" | "children" | "style"
> {
  children?: React.ReactNode;
  style?: React.CSSProperties;
  className?: string;
  /**
   * Heading level of the element wrapping the trigger. Match it to the
   * page outline.
   */
  level?: 2 | 3 | 4 | 5 | 6;
}

const headings = { 2: "h2", 3: "h3", 4: "h4", 5: "h5", 6: "h6" } as const;

/** The full-width row that opens and closes its item. Renders inside a heading. */
export function AccordionTrigger({
  level = 3,
  className,
  children,
  ...props
}: AccordionTriggerProps) {
  const variant = useContext(VariantContext);
  const Heading = headings[level];
  return (
    <BaseAccordionHeader render={<Heading />} className="m-0 flex">
      <BaseAccordionTrigger
        className={cx(
          "group/trigger flex min-h-11 w-full cursor-pointer items-center gap-3 py-2.5 text-left text-label text-ink focus-ring -outline-offset-2 select-none",
          "transition-colors duration-100 ease-snap",
          "hover:bg-sunken data-disabled:cursor-not-allowed data-disabled:text-ink-disabled data-disabled:hover:bg-transparent",
          "[&_svg]:size-4 [&_svg]:shrink-0",
          variant === "divided" ? "px-3" : "px-4",
          className,
        )}
        {...props}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {children}
        </span>
        <IconChevronDown
          aria-hidden
          className="text-ink-tertiary transition-transform duration-200 ease-soft group-data-disabled/trigger:text-ink-disabled group-data-open/trigger:rotate-180"
        />
      </BaseAccordionTrigger>
    </BaseAccordionHeader>
  );
}

export interface AccordionPanelProps extends Omit<
  React.ComponentProps<typeof BaseAccordionPanel>,
  "className" | "children" | "style"
> {
  children?: React.ReactNode;
  style?: React.CSSProperties;
  /** Classes for the padded content box inside the animated panel. */
  className?: string;
}

/** The content revealed by a trigger. Animates its height open and closed. */
export function AccordionPanel({
  className,
  children,
  ...props
}: AccordionPanelProps) {
  const variant = useContext(VariantContext);
  return (
    <BaseAccordionPanel
      className="h-(--accordion-panel-height) overflow-hidden transition-[height] duration-200 ease-soft data-ending-style:h-0 data-starting-style:h-0"
      {...props}
    >
      <div
        className={cx(
          "pt-0.5 pb-4 text-body text-ink-secondary",
          variant === "divided" ? "px-3" : "px-4",
          className,
        )}
      >
        {children}
      </div>
    </BaseAccordionPanel>
  );
}
