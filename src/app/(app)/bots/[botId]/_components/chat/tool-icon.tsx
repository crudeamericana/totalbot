import { appLogoUrl } from "~/app/(app)/bots/[botId]/_utils/tool-display";
import type { ToolIconKind } from "~/app/(app)/bots/[botId]/_utils/tool-display";
import { Spinner } from "~/design-system/components/spinner";
import {
  IconCheck,
  IconCircleWarning,
  IconSearch,
  IconTerminal,
} from "~/design-system/icons";

/**
 * The mark at the start of a tool row: a spinner while it runs, a warning when it failed, else the logos
 * of the apps it reached, or a search or terminal mark for those steps.
 */
export function ToolIcon({
  kind,
  apps,
  running,
  failed,
}: {
  kind: ToolIconKind;
  apps: string[];
  running: boolean;
  failed: boolean;
}) {
  if (running) return <Spinner size="sm" label={null} />;
  if (failed) return <IconCircleWarning className="text-caution-ink" />;
  if (kind === "search") return <IconSearch />;
  if (kind === "terminal") return <IconTerminal />;
  if (kind === "plain") return <IconCheck className="text-positive-ink" />;
  return (
    <span className="flex items-center -space-x-1">
      {apps.slice(0, 3).map((app) => (
        <span key={app} className="size-4 shrink-0">
          {/* Composio's CDN draws each logo for a light page and a dark one; the theme picks which shows. */}
          <img
            src={appLogoUrl(app, "light")}
            alt=""
            loading="lazy"
            className="size-4 rounded-inner object-contain theme-dark:hidden"
          />
          <img
            src={appLogoUrl(app, "dark")}
            alt=""
            loading="lazy"
            className="hidden size-4 rounded-inner object-contain theme-dark:block"
          />
        </span>
      ))}
    </span>
  );
}
