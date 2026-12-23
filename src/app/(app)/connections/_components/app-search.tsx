"use client";

import { Input } from "~/design-system/components/input";
import { Toolbar } from "~/design-system/components/toolbar";
import { IconSearch } from "~/design-system/icons";

/** The search box over Composio's catalog and your apps. */
export function AppSearch({
  value,
  onChange,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The input, so Clear can put focus back in it. */
  inputRef: React.Ref<HTMLInputElement>;
}) {
  return (
    <Toolbar className="w-64">
      <Input
        ref={inputRef}
        type="search"
        aria-label="Search apps"
        placeholder="Search apps"
        iconStart={<IconSearch />}
        value={value}
        onValueChange={(next) => onChange(next)}
      />
    </Toolbar>
  );
}
