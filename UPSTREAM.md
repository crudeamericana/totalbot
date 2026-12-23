# Upstream baseline

ComposioHQ/botstack, commit `266f90910c7ebfc5b3aed2bf8eb16ba3d71c7a4b`, MIT. Source contents imported with matching Git objects; this is a snapshot import, not upstream commit ancestry. Upstream automated GitHub workflow files are not enabled in this repository. The original totalbot README and local protocol proof remain intact.

## Original upstream README

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png" />
    <img src=".github/assets/banner-light.png" alt="Botstack" width="100%" />
  </picture>
</p>

Botstack is an open-source app for running your own AI bots. Each person who signs in creates bots that chat
on the web, Slack, Telegram and iMessage, use thousands of apps through [Composio](https://composio.dev), and
remember across conversations. One command sets it up and deploys it to your Vercel account.

## Get started

```bash
npx create-botstack
```

The CLI asks a few questions (name, model, channels), then creates a private GitHub repository, a Vercel
project with Postgres and Redis, and deploys. Run it again in the same folder to continue or to add a
channel.

You need:

- Node.js 26.15 or later, and the [GitHub CLI](https://cli.github.com)
- A [Vercel](https://vercel.com) account
- A [Composio](https://composio.dev) API key
- A [Photon](https://photon.codes) account, for iMessage or Telegram

## Channels

| Channel  | Through                                     |
| -------- | ------------------------------------------- |
| Web      | Built in                                    |
| Slack    | Composio's Slack bot, nothing to install    |
| Telegram | Photon, with a bot you make in Telegram     |
| iMessage | Photon, each person adds their phone number |

## Develop

```bash
pnpm install
cp .env.example .env   # fill in the values
./start-database.sh
pnpm db:migrate
pnpm dev
```

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) is the contributors guide. Report security issues privately as
[SECURITY.md](SECURITY.md) describes.

## License

[MIT](LICENSE). Includes [open-bot-avatar](packages/open-bot-avatar) by Dominik Scholz (MIT) and started from
[create-t3-app](https://github.com/t3-oss/create-t3-app) (MIT).
