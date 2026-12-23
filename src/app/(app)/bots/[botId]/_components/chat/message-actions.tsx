import { CopyButton } from "~/design-system/components/copy-button";
import { IconButton } from "~/design-system/components/button";
import { Tooltip } from "~/design-system/components/tooltip";
import { cx } from "~/design-system/lib/cx";
import { IconReply } from "~/design-system/icons";

/**
 * Copy and Reply under a message. They show while the pointer is over the message or focus is in
 * them, and always on touch screens, where there is no hover to find them by.
 */
export function MessageActions({
  text,
  onReply,
  className,
}: {
  text: string;
  onReply: (text: string) => void;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex gap-0.5 opacity-0 transition-opacity duration-100 ease-snap group-hover/message:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100",
        className,
      )}
    >
      <CopyButton value={text} label="Copy" size="xs" />
      <Tooltip content="Reply">
        <IconButton aria-label="Reply" size="xs" onClick={() => onReply(text)}>
          <IconReply />
        </IconButton>
      </Tooltip>
    </div>
  );
}
