import { cx } from "./cx";

/**
 * Class recipes shared by more than one component, so that every popup,
 * menu row and text field has the same chrome. Compose them with `cx`.
 */

/** The surface of any floating panel: menus, popovers, toasts. */
export const popupSurface =
  "rounded-popup border border-line bg-surface font-sans text-body text-ink shadow-medium outline-none";

/**
 * Enter/exit motion for a popup anchored to a trigger. Goes on the UI SDK
 * Content part, which supplies `--transform-origin`.
 */
export const popupMotion =
  "origin-(--transform-origin) transition-[opacity,scale] duration-150 ease-soft data-starting-style:scale-[0.97] data-starting-style:opacity-0 data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-closed:scale-[0.97] data-closed:opacity-0 data-ending-style:duration-100";

/** A row in a menu. 32px tall. */
export const menuItem =
  "relative flex min-h-8 cursor-default items-center gap-2 rounded-control px-2 py-1.5 text-label font-normal text-ink outline-none select-none data-highlighted:bg-wash data-disabled:text-ink-disabled data-disabled:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-tertiary";

/** A divider between groups in a menu. The popup must have `p-1`. */
export const menuSeparator = "-mx-1 my-1 h-px bg-line";

/**
 * The box of a text input; pair with a
 * `fieldSize`. The hover border applies only at rest, never over the focus,
 * invalid or disabled one. Open is `data-open` (UI SDK) or `data-popup-open` (set by wrappers).
 */
export const fieldChrome =
  "focus-field rounded-control border border-line-strong bg-surface text-ink shadow-low transition-[border-color,box-shadow,background-color] duration-100 placeholder:text-ink-tertiary [&:not(:focus-within,[data-focused],[data-popup-open],[data-open],[data-invalid],[aria-invalid=true],[data-disabled],:disabled)]:hover:border-ink-tertiary data-invalid:border-critical aria-invalid:border-critical data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-sunken data-disabled:text-ink-disabled data-disabled:shadow-none disabled:cursor-not-allowed disabled:border-line disabled:bg-sunken disabled:text-ink-disabled disabled:shadow-none";

/**
 * Field heights match Button sizes so they line up in a row. `md` and `lg`
 * render 16px text below the `sm` breakpoint so iOS does not zoom on focus.
 */
export const fieldSize = {
  sm: "h-7 px-2 text-label font-normal",
  md: "h-8 px-2.5 text-[16px] leading-5 sm:text-body",
  lg: "h-10 px-3 text-[16px] leading-5 sm:text-body",
} as const;

export type FieldSize = keyof typeof fieldSize;

/**
 * The popup of a dropdown menu. Scrolls when the
 * viewport is shorter than the list.
 */
export const menuPopup = cx(
  popupSurface,
  popupMotion,
  "max-h-(--available-height) min-w-[180px] overflow-y-auto overscroll-contain p-1",
);
