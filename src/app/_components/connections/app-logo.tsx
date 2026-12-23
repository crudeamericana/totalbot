"use client";

import { useState } from "react";

/** An app's logo at its own size, or its first letter on a tile when Composio has no logo or it fails to load. */
export function AppLogo({
  name,
  logoUrl,
}: {
  name: string;
  logoUrl: string | undefined;
}) {
  const [failed, setFailed] = useState(false);

  if (logoUrl === undefined || failed) {
    return (
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-control bg-wash-strong text-label font-medium text-ink-secondary"
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    // A remote logo from Composio's CDN; next/image would need every logo host listed in the config.
    <img
      src={logoUrl}
      alt=""
      loading="lazy"
      className="size-8 shrink-0 object-contain"
      onError={() => setFailed(true)}
    />
  );
}
