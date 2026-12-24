"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Avatar } from "~/design-system/components/avatar";
import { IconButton } from "~/design-system/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/design-system/components/dropdown-menu";
import { toast } from "~/design-system/lib/toast";
import { Tooltip } from "~/design-system/components/tooltip";
import { IconGear, IconLogout } from "~/design-system/icons";
import { authClient } from "~/server/better-auth/client";

/** The person signed in, as the rail's account button shows them. */
export type AccountUser = {
  name: string;
  email: string;
  image?: string | null;
};

/** The rail's last button: your avatar, opening your account's menu (who you are, Settings, Sign out). */
export function AccountMenu({
  user,
  inSettings,
}: {
  user: AccountUser;
  inSettings: boolean;
}) {
  const router = useRouter();
  const name = user.name.trim() === "" ? user.email : user.name;
  const signOut = async () => {
    const { error } = await authClient.signOut();
    if (error) {
      toast.error("Couldn't sign you out. Try again.");
      return;
    }
    router.push("/");
    router.refresh();
  };

  return (
    <DropdownMenu>
      <Tooltip content="Account" side="right">
        <DropdownMenuTrigger
          render={
            <IconButton
              size="lg"
              aria-label="Account"
              aria-current={inSettings ? "page" : undefined}
              className="rounded-full aria-[current=page]:bg-wash-strong data-open:bg-wash-strong"
            >
              <Avatar name={name} src={user.image} size="lg" />
            </IconButton>
          }
        />
      </Tooltip>
      <DropdownMenuContent
        side="right"
        align="end"
        sideOffset={12}
        className="min-w-56"
      >
        <div className="flex flex-col px-2 py-1.5">
          <span className="truncate text-body font-medium text-ink">
            {name}
          </span>
          <span className="truncate text-caption text-ink-tertiary">
            {user.email}
          </span>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          icon={<IconGear />}
          render={<Link href="/settings" />}
        >
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/setup" />}>
          Get started
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/computer" />}>
          Computer and approvals
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/app-actions" />}>
          App approvals
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/model" />}>
          Your AI
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/usage" />}>
          Zip Usage
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/mail-approvals" />}>
          Mail approvals
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/agent-mail" />}>
          Agent email
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/delegations" />}>
          Delegated work
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/assistants" />}>
          Extra assistants
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem icon={<IconLogout />} onClick={() => void signOut()}>
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
