# Design system

Botstack's own tokens and React components, built on UI SDK.
It lives in `src/design-system/`, outside `src/app/`, so Next.js
serves nothing from it.

Every component, with when to use it and when to pick its neighbour, is listed
in `INDEX.md`; keep it and this file in step.

It holds only what the app uses: knip fails on an unused component, export or
icon, so add one in the change that first uses it.

It is self-contained: nothing here imports from the rest of the app, and
behavior comes from UI SDK, not Radix or shadcn.

## Layout

| Path                     | What                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `styles/tokens.css`      | Every token, light and dark, plus the `type-eyebrow`, `focus-ring`, `focus-field` utilities |
| `lib/cx.ts`              | Class join + Tailwind conflict resolution. Use it for every `className`                     |
| `lib/recipes.ts`         | Class recipes shared across components (popup surface, menu row, field chrome)              |
| `lib/format.ts`          | How counts and relative times are written                                                   |
| `lib/toast.ts`           | `toast()`, for the `Toaster` in `components/toast.tsx`                                      |
| `icons.ts`               | The icon set: Lucide icons under short names, with size and stroke set in one place         |
| `theme/theme-script.tsx` | Sets the theme on `<html>` before first paint                                               |
| `components/<name>.tsx`  | One file per component, imported by path (no barrel)                                        |

## Rules for components

**Tokens only.** Colors: `canvas surface sunken wash wash-strong inverse scrim bubble-bot`
(surfaces), `ink ink-secondary ink-tertiary ink-disabled ink-inverse` (text),
`line line-strong` (borders), `action action-hover action-pressed action-ink
action-wash action-line on-action`, and for each of `positive caution critical
violet teal`: `x` (solid), `x-ink` (text), `x-wash` (tinted background),
`x-line` (tinted border). No raw palette classes (`bg-blue-500`), no hex, no
`dark:` variant: the token values change with the theme.

**Type.** `text-title heading body-lg body label caption micro code`. Each sets size, line height, tracking and weight; add
`font-medium`/`font-normal` only to deviate. `type-eyebrow` for section, group and column labels: 12px medium in the UI
typeface, sentence case. `font-mono` is for data only (code, IDs, slugs,
keys), never for labels or headings. Numbers that change or align: `tabular-nums`.

**Shape.** `rounded-control` (6px: buttons, inputs, menu rows; nothing standalone is
sharper), `rounded-inner` (4px: a part nested inside a control, and marks
under 20px such as a checkbox or a key),
`rounded-box` (6px: cards, frames), `rounded-popup` (6px: anything floating),
`rounded-bubble` (12px: chat bubbles, a bot's tile in the rail or the avatar picker, and the picker's frame).
`rounded-full` only where the round shape carries meaning: a radio, a
person's avatar, a status dot, and Badge, whose pill shape marks it as a
label beside square controls. Shadows: `shadow-low` (resting
controls), `shadow-medium` (anchored popups), `shadow-high` (dialogs).

**Borders always name their color.** A bare `border` takes `currentColor`, so
write `border border-line`, never a bare `border`.

**Sizes.** Controls are 24 / 28 / 32 / 40px tall (`xs sm md lg`), default `md`.
Every control that can sit in a row with another (Button, Input, segmented
Tabs) defaults to the same 32px, so a filter
beside a search box lines up without a size prop. Never set a height on one
with `className`; if two controls in a row differ, one of them was given a
non-default `size`.
Icons are Lucide icons, imported from `~/design-system/icons`
(never from `lucide-react` directly; add missing ones to that file, where
their default size and stroke are set). They are sized by the parent with
`[&_svg]:size-4` (3.5 in `xs`/`sm`); never pass a size class at the call site
of a component that sizes its icons. Third-party app marks are not icons: use
an image.

**No containers around icons or logos.** An icon or an app logo sits directly on the background at its own size. Do not put it in a tile,
circle or bordered box to make it feel like an object. The exceptions are
functional: a letter fallback (Avatar) needs a tile to read as a mark, and a
logo over a photo or tinted surface may sit on a white tile.

**Focus.** `focus-ring` on anything clickable, `focus-field` on text fields
and field-like triggers. Never remove focus styling without replacing it.

**State comes from data attributes.** Style UI SDK state with
`data-disabled:` `data-checked:` `data-highlighted:` `data-open:`
`data-selected:` `data-invalid:` etc. Names differ between parts: check the
Data Attributes list in the component's doc rather than guessing. Disabled is always `text-ink-disabled` and, for filled
controls, `bg-wash`.

**Popups** render in place, in the browser's top layer: there is no Portal or
Positioner part, and no z-index to manage. Placement props (`side`, `align`,
`sideOffset`, `collisionPadding`) go on the Content part. Content is a
`popover` element, so it must set its own surface and text: start from
`popupSurface` + `popupMotion` in `lib/recipes.ts`. Menu rows use `menuItem`.

**Motion.** Transitions over keyframes. 100ms for hover/press color, 150ms for
popups, 200-250ms for dialogs and drawers; `ease-snap` for small state changes,
`ease-soft` for anything entering. Enter/exit through `data-starting-style:` /
`data-ending-style:`, and repeat the exit's end state on `data-closed:`
(`data-ending-style:opacity-0 data-closed:opacity-0`): the ending style drops
off a moment before the popup unmounts, and without it the popup fades back
in for a frame and flashes. Never `transition-all`.

**API.**

- UI SDK for behavior (`@ui-sdk/react/<component>`); read its docs in
  `node_modules/@ui-sdk/react/docs/components/<name>.md` before use. Parts are
  flat named imports (`Dialog`, `DialogContent`, `DialogTitle`), with no
  `X.Root` namespaces. `renderElement` and `mergeProps`, for a wrapper of our
  own that takes `render`, come from `@ui-sdk/react/primitive`.
- Named exports only. Props interface exported as `<Name>Props`, extending
  `React.ComponentProps<typeof Part>` with
  `Omit<…, "className" | "children" | "style">` and those three re-declared as
  plain values, since a part accepts each as a function of its state.
- Every prop the component adds gets a JSDoc line; every exported component
  gets a one-line JSDoc saying what it is for.
- Compound parts for anything with structure (`Card`, `CardHeader`, …);
  a single component with props for anything atomic (`Badge`).
- `"use client"` only when the file uses hooks, event handlers or UI SDK.
- Variants with `cva`; always pass the result through `cx(…, className)`.

## Rules for screens

The components named here make a common layout mistake impossible; use them
rather than building the same thing by hand.

**The page column is `Page`.** It sets the width, the gutters and the space
between sections. A screen never writes `mx-auto max-w-page px-4 py-6` or a
`gap-*` between its sections by hand. Its top is a `PageHeader` when the page
is about one thing; each section is a `PageSection`. Spacing set on a parent
does not reach through a wrapper element, so nothing should sit between a
section and its page.

**A list of rows is an `ItemList`, never a hand-built `divide-y` list.** Rows
that lay themselves out one by one cannot line up: a badge, a time and a
button start at a different place in every row. `ItemList` owns the columns
and each `Item` fills them with `ItemCell`s, so they align down the list.
Every row renders the same cells, an empty `ItemCell` where it has nothing.
A row's buttons go in `ItemActions` with the main one last, as in a dialog's
footer, so the main button ends at the same place in every row.
A row holds a title, one line, and at most two trailing cells that explain
themselves: a badge, a button. A date in a row carries its word in the cell
("Connected Aug 27", "Active 2 hr ago").

**A row says one thing.** Its title, and at most one short line under it that
says the one thing a reader needs before acting. Which bot runs it, when it
last ran, whether it is on: each is a column of its own (`ItemCell`) or lives
in the detail view. Never join facts in the description with a middle dot.
A condition that several rows share is a short badge in each row's trailing
cell ("Reconnect") and one note under the list that says what it means.
It is never a sentence repeated in every row's description.

**A row of buttons that starts at the text's left edge has no ghost button
first.** A ghost button has no edge, so its label starts a padding's width to
the right of the text above it. In an `Alert`'s `actions` the quiet button is
outlined; ghost is for the end of a row.

**A last line of two words is fine; one word is not.** Descriptions are set
`text-pretty`, which keeps a single word from standing alone. They are not
balanced: balancing ends every line short of the edge and makes the box look
squeezed. Never fix a wrap with a manual break; shorten the sentence.

**A dialog's text runs to the body's edge.** `DialogHeader` keeps only the
title clear of the close button, so the description wraps at the same edge
as the list or form under it. Pick the dialog's `size` for its widest row:
a row with media, two lines and a trailing cell needs `md`, not `sm`.

**A dialog does one job, and its last button names it.** "Create bot",
"Save", "Connect", never a bare "Done" or "OK" for a dialog that changes
something. Two ways of doing the same job are `Tabs` at the top of the body,
the usual way first; never a footnote that swaps the dialog for another. A
choice about the result once it exists belongs on the item, not in the dialog
that starts it.

**The controls above a list are a `Toolbar`.** Search first, then filters, the
view's buttons at the far end. It never leaves one control alone on a second
line.

**Figures share one form.** Use `lib/format.ts` for every count and relative
time in a row, a badge or a summary. A figure always carries its unit:
`12 runs`, not a bare number. One fact is named one way everywhere: not "runs" on one screen and
"jobs" on the next. Time is `formatAgo`: "Just now", never "0 min ago".

**Case.** Title Case: destinations (navigation, page titles, tabs), section
headings (`SectionHeader`, `PageSection`), and count labels where they stand
alone ("3 Routines" in a heading or badge). Sentence case:
buttons, menu items, field labels, descriptions, toasts, and a count inside a
sentence ("runs 3 routines").

**Text wraps on purpose.** Centred text (`EmptyState`, a `PageHeader` title)
is balanced. Running text is `text-pretty` and no wider than `max-w-prose`.
The primitives set this; if a paragraph ends on one orphan word, it was
written outside them or its measure is being squeezed by what sits beside it.

**One thing, one treatment.** The same status has one badge, and the same
action one name ("Remove" is not "Delete" elsewhere). A control that turns a setting on sits at the
end of its row, never before the label. A result is `toast.success`, so it
carries its check; a plain `toast` is for a neutral notice. A destructive
confirm is `tone="critical"`. A question is one window, not a second kind:
`ConfirmDialog` for two answers, and for more, `Dialog alert` with the same
parts as any dialog.

## Copy

- Copy is sentence case, plain, and specific. No exclamation marks.
- Examples and placeholders use real content (bots, apps, connections,
  routines). No lorem ipsum, no "Item 1".
