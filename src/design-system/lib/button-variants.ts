import { cva } from "class-variance-authority";

export const buttonVariants = cva(
  [
    "focus-ring rounded-control relative inline-flex shrink-0 items-center justify-center",
    "border border-transparent font-medium whitespace-nowrap select-none",
    "ease-snap cursor-pointer transition-[background-color,border-color,color,scale] duration-100",
    "active:scale-[0.98] data-disabled:cursor-not-allowed data-disabled:active:scale-100",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-action text-on-action hover:bg-action-hover active:bg-action-pressed data-disabled:bg-wash data-disabled:text-ink-disabled",
        secondary:
          "border-line-strong bg-surface text-ink shadow-low hover:bg-sunken active:bg-wash data-disabled:border-line data-disabled:bg-surface data-disabled:text-ink-disabled data-disabled:shadow-none",
        tertiary:
          "bg-wash text-ink hover:bg-wash-strong active:bg-wash-strong data-disabled:bg-wash data-disabled:text-ink-disabled",
        ghost:
          "text-ink-secondary hover:bg-wash hover:text-ink active:bg-wash-strong data-disabled:bg-transparent data-disabled:text-ink-disabled",
        critical:
          "bg-critical hover:bg-critical-hover active:bg-critical-hover data-disabled:bg-wash data-disabled:text-ink-disabled text-on-action",
      },
      size: {
        xs: "text-caption h-6 gap-1 px-2 [&_svg]:size-3.5",
        sm: "text-label h-7 gap-1.5 px-2.5 [&_svg]:size-3.5",
        md: "text-label h-8 gap-1.5 px-3 [&_svg]:size-4",
        lg: "text-body h-10 gap-2 px-4 [&_svg]:size-4",
      },
      iconOnly: { true: "px-0", false: "" },
    },
    compoundVariants: [
      { iconOnly: true, size: "xs", class: "w-6" },
      { iconOnly: true, size: "sm", class: "w-7" },
      { iconOnly: true, size: "md", class: "w-8" },
      { iconOnly: true, size: "lg", class: "w-10" },
    ],
    defaultVariants: { variant: "secondary", size: "md", iconOnly: false },
  },
);
