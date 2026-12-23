import { addPhone } from "~/server/api/routers/channels/add-phone";
import { connectSlack } from "~/server/api/routers/channels/connect-slack";
import { disconnect } from "~/server/api/routers/channels/disconnect";
import { finishSlack } from "~/server/api/routers/channels/finish-slack";
import { list } from "~/server/api/routers/channels/list";
import { slackLinkCode } from "~/server/api/routers/channels/slack-link-code";
import { telegramLink } from "~/server/api/routers/channels/telegram-link";
import { createTRPCRouter } from "~/server/api/trpc";

export const channelsRouter = createTRPCRouter({
  list,
  connectSlack,
  finishSlack,
  slackLinkCode,
  addPhone,
  telegramLink,
  disconnect,
});
