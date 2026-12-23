# Component index

Every primitive in `src/design-system/components`, one line each. Read this
before building UI or deciding a component does not exist. Import by path,
with no barrel: `~/design-system/components/<file>`.

Each line: what it is for, when to pick a neighbour instead, and the file.

## Actions

- Button, IconButton: runs an action. To navigate, pass `render={<Link href="…" />}`. `IconButton` needs an `aria-label`. `button`
- CopyButton: copies a value and confirms with a check; put it beside any value worth copying. `copy-button`
- SectionHeader: the title line above a section, with an optional `action` for all of it. Use Button for an action that belongs to a single row. `section-header`
- ShowMore: reveals the rest of a secondary list. When the list is the page, show every row and let search narrow it. `show-more`

## Forms

- Field, FieldLabel, FieldError: label and error for any control. Wrap every labelled control in one. `field`
- Input: a single-line text field. `type="search"` with `iconStart` for search boxes. `input`
- Switch: a setting that takes effect the moment it is flipped. `switch`
- RadioGroup, Radio: exactly one of a few options, all visible. `radio-group`

## Overlays

- Dialog (and parts): a modal window for a short focused task; `size="full"` for a full-screen viewer such as a lightbox; `alert` for a question that must be answered, with content ConfirmDialog cannot hold. Use ConfirmDialog for a yes-or-no question. `dialog`
- ConfirmDialog: a question with two answers, such as a delete: the title, what happens, the pending state and typing a name to confirm. Built on `Dialog alert`; use that for three answers or extra content, and Dialog for a task with fields. `confirm-dialog`
- Popover, PopoverTrigger, PopoverContent, PopoverTitle: a small panel anchored to its trigger, for content too long or too interactive for a Tooltip. Use DropdownMenu for a list of actions. `popover`
- Tooltip, TooltipProvider: a few words naming a control. Never the only way to learn something. `tooltip`
- DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator: actions opened from a button. `dropdown-menu`
- Toaster, `toast()`: confirms something just happened. Mount `Toaster` once at the root; call `toast()` from `lib/toast`. Use Alert for a state that persists. `toast`

## Feedback

- Alert: a message about the state of a page or section, inline. Use toast for a confirmation. `alert`
- EmptyState: what a list shows with nothing in it, or after loading failed. A no-results state is separate: a short line with a Clear button. `empty-state`
- Spinner: an indeterminate wait. Use Skeleton when the shape of the content is known. `spinner`
- Skeleton, SkeletonText: a placeholder in the shape of loading content. Match its corner with `radius` (`control`, `box`, `full`), not a `rounded-*` class. `skeleton`

## Labels and data

- Badge: a static pill for status, category or count. `badge`
- Kbd, KbdGroup: a key or shortcut. `kbd`
- Avatar: a person, with a letter fallback. An app's logo is an image, not an Avatar. `avatar`

## Structure

- Page, PageHeader, PageSection: the column a screen sits in, the top of a page about one thing, and one titled section. They own width, gutters and the space between blocks; never hand-build a page container or put a gap between sections yourself. `page`
- ItemList, Item, ItemCell, ItemActions: a bordered list of rows whose trailing columns (who, when, status, actions) line up down the list. Use it for every row list; a hand-built `divide-y` list will not align. `item-list`
- Toolbar: the row of controls above a list: search, filters, then the view's buttons. `toolbar`
- Card, CardHeader, CardTitle, CardDescription, CardContent: a bordered surface grouping related content. Not for a single icon or logo. `card`
- Tabs, TabsList, Tab, TabsPanel: switches between views of one subject. `tabs`
- Accordion, AccordionItem, AccordionTrigger, AccordionPanel: a stack of headings that each reveal a panel. `accordion`
- ScrollArea: a bounded scrolling region with a themed scrollbar. Leave the page itself on the browser's scrollbar. `scroll-area`

## Not components

- Figures: `~/design-system/lib/format` (`formatCount`, `formatAgo`). Every count and relative time in a row, badge or summary goes through these.
- Icons: `~/design-system/icons`, Lucide under short names, with size and stroke set once. Add a missing one to that file; never import `lucide-react` directly.
- Class recipes: `~/design-system/lib/recipes` (`popupSurface`, `popupMotion`, `menuItem`, `menuSeparator`, `menuPopup`, `fieldChrome`, `fieldSize`).
- `cx`: `~/design-system/lib/cx`, for every `className`.
- Theme: `~/design-system/theme/theme-script` (`ThemeScript`, rendered once in the root layout's `<head>`), which sets light or dark before first paint.
