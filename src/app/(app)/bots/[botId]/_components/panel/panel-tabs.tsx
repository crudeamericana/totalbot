"use client";

import { AvatarEditor } from "~/app/(app)/bots/[botId]/_components/panel/avatar-editor";
import { BotMenu } from "~/app/(app)/bots/[botId]/_components/panel/bot-menu";
import { NameEditor } from "~/app/(app)/bots/[botId]/_components/panel/name-editor";
import type { ChatBot } from "~/app/(app)/bots/[botId]/_utils/chat-message";
import { ActivityTab } from "~/app/(app)/bots/[botId]/_components/panel/activity-tab";
import { AppsTab } from "~/app/(app)/bots/[botId]/_components/panel/apps-tab";
import { MemoryTab } from "~/app/(app)/bots/[botId]/_components/panel/memory-tab";
import {
  Tab,
  Tabs,
  TabsList,
  TabsPanel,
} from "~/design-system/components/tabs";

/** The side panel: the bot's profile, then its tabs (Activity, Apps, Memory). */
export function PanelTabs({ bot }: { bot: ChatBot }) {
  const botId = bot.id;
  return (
    <Tabs defaultValue="activity" className="gap-5">
      <div className="relative flex flex-col items-center gap-2 pt-4">
        {/* Across from the panel's Close, which sits 12 px from its corner. */}
        <BotMenu bot={bot} className="absolute -top-1 -left-1" />
        <AvatarEditor bot={bot} />
        <h2>
          <NameEditor bot={bot} />
        </h2>
      </div>
      <TabsList aria-label="Panel sections" className="self-center">
        <Tab value="activity">Activity</Tab>
        <Tab value="apps">Apps</Tab>
        <Tab value="memory">Memory</Tab>
      </TabsList>
      <TabsPanel value="activity">
        <ActivityTab botId={botId} />
      </TabsPanel>
      <TabsPanel value="apps">
        <AppsTab botId={botId} />
      </TabsPanel>
      <TabsPanel value="memory">
        <MemoryTab botId={botId} />
      </TabsPanel>
    </Tabs>
  );
}
