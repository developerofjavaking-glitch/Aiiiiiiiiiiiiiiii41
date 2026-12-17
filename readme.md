<div align="center">

<img src="docs/banner.svg" alt="Boom AI" width="100%">

# Boom AI · Telegram AI Bot

**A fast, serverless Telegram AI assistant with memory, personas, multi-language replies and zero dependencies.**

Powered by [OpenRouter](https://openrouter.ai) · Hosted on [Vercel](https://vercel.com)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FYOUR_USERNAME%2FYOUR_REPO&env=BOT_TOKEN,OPENROUTER_API_KEY,TELEGRAM_WEBHOOK_SECRET&envDescription=Bot%20token%20from%20BotFather%2C%20OpenRouter%20key%20and%20a%20random%20webhook%20secret&project-name=boom-ai-bot)

![Version](https://img.shields.io/badge/version-4.1.0-8B5CF6?style=flat-square)
![Node](https://img.shields.io/badge/node-%E2%89%A518-22D3EE?style=flat-square)
![Dependencies](https://img.shields.io/badge/dependencies-0-22c55e?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square)

</div>

---

## Table of Contents

1. [Features](#features)
2. [How it works](#how-it-works)
3. [Quick start](#quick-start)
4. [Environment variables](#environment-variables)
5. [Webhook setup](#webhook-setup)
6. [Commands](#commands)
7. [Customization](#customization)
8. [Local development](#local-development)
9. [Project structure](#project-structure)
10. [Security](#security)
11. [Troubleshooting](#troubleshooting)
12. [License](#license)

---

## Features

<img src="docs/features.svg" alt="Feature overview" width="100%">

- 💾 **Memory**: remembers the recent messages of each chat (default 12 messages, 7-day TTL).
- 🎭 **Personas**: Balanced, Coder, Teacher, Writer, Analyst, Concise and Friendly.
- 🌐 **Languages**: English, বাংলা, हिन्दी, العربية, Español, Français, Deutsch, 中文, any custom language via `/lang`, or *Auto* (match the user).
- 🔄 **Regenerate / New chat** buttons under every answer.
- 🧠 **One model, zero fuss**: every answer comes from `openrouter/free`, OpenRouter's free router. Rate limits and empty answers are retried automatically.
- 🌍 **/translate** and 📝 **/summarize**, which also work by replying to any message.
- 👥 **Group support**: replies only when mentioned or replied to.
- 🛡 **Protection**: per-user rate limit, private mode (`ALLOWED_USER_IDS`), timing-safe webhook secret check, update de-duplication.
- 📣 **Admin tools**: `/stats` and `/broadcast`.
- 🔐 **Privacy commands**: `/privacy` explains what is stored, `/forget` deletes it.
- 🩺 **Status page** at `/` and a secret-free health check at `/health`.

<div align="center">
<img src="docs/chat-preview.png" alt="Example conversation" width="380">
</div>

---

## How it works

Boom AI does not use long-polling. It is a **Vercel serverless function behind a Telegram webhook**, so nothing runs when nobody is chatting.

<img src="docs/architecture.svg" alt="Architecture" width="100%">

<img src="docs/flow.svg" alt="Message pipeline" width="100%">

| Route | Purpose |
| --- | --- |
| `POST /webhook` | Telegram sends updates here (rewritten to `/api/bot`) |
| `POST /api/webhook` | Alias of the same handler (`api/webhook.js`) |
| `GET /setup?secret=…` | One-click webhook installer and diagnostics |
| `GET /health` | Health check without secrets |
| `GET /` | Landing and status page |

> Telegram allows **one webhook per bot**. Use either `/webhook` or `/api/webhook`, not both.

---

## Quick start

<img src="docs/setup-steps.svg" alt="Five setup steps" width="100%">

1. **Create the bot** with [@BotFather](https://t.me/BotFather) (`/newbot`) and copy the token.
2. **Create an OpenRouter key** at [openrouter.ai/keys](https://openrouter.ai/keys).
3. **Deploy to Vercel** (button above, or import your GitHub repository).
4. **Add the environment variables** (see below) and **redeploy**.
5. **Open the setup link** once, then send `/start` to your bot:

```
https://YOUR-APP.vercel.app/setup?secret=YOUR_WEBHOOK_SECRET
```

Success looks like this:

```json
{ "ok": true, "message": "Webhook installed for @yourbot" }
```

---

## Environment variables

Set them in **Vercel → Project → Settings → Environment Variables**. Changes only apply after a **redeploy**.

| Variable | Required | Description |
| --- | :---: | --- |
| `BOT_TOKEN` | ✅ | Token from @BotFather |
| `OPENROUTER_API_KEY` | ✅ | Key from OpenRouter |
| `TELEGRAM_WEBHOOK_SECRET` | ⭐ | Random string, only `A-Z a-z 0-9 _ -` (max 256). Protects the webhook and `/setup` |
| `UPSTASH_REDIS_REST_URL` | optional | Upstash Redis URL for lasting memory and stats |
| `UPSTASH_REDIS_REST_TOKEN` | optional | Upstash Redis token |
| `ADMIN_IDS` | optional | Comma-separated Telegram user IDs allowed to use `/stats` and `/broadcast` |
| `ALLOWED_USER_IDS` | optional | If set, only these user IDs can use the bot (private mode) |
| `MODEL` | optional | Single OpenRouter model ID (default `openrouter/free`) |
| `RATE_LIMIT_PER_MINUTE` | optional | Messages per user per minute (default `12`) |
| `MEMORY_MESSAGES` | optional | Messages remembered per chat (default `12`, max `40`, rounded down to an even number) |
| `SYSTEM_PROMPT` | optional | Replaces the default system prompt |
| `WELCOME_IMAGE_URL` | optional | Absolute URL of the `/start` banner |
| `BOT_USERNAME` | optional | Bot username without `@` (used for group mentions) |
| `PUBLIC_URL` | optional | Your stable production URL, used when registering the webhook |

> Without Redis the bot still works, but memory lives in the warm serverless instance and can reset on a cold start.

---

## Webhook setup

### Option A: setup page (recommended)

Reads `BOT_TOKEN` from Vercel, registers the webhook at `/webhook`, and also registers the command menu and bot description.

```
https://YOUR-APP.vercel.app/setup?secret=YOUR_WEBHOOK_SECRET
```

| Action | Link |
| --- | --- |
| Check status | `…/setup?secret=YOUR_WEBHOOK_SECRET&action=info` |
| Remove webhook | `…/setup?secret=YOUR_WEBHOOK_SECRET&action=delete` |
| Clear pending updates | add `&drop=1` to any link above |

### Option B: Telegram API link

Replace `<BOT_TOKEN>`, `<YOUR-APP>` and `<YOUR_WEBHOOK_SECRET>` with your real values (no spaces, no `<>`):

```
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<YOUR-APP>.vercel.app/api/webhook&secret_token=<YOUR_WEBHOOK_SECRET>
```

Expected answer:

```json
{ "ok": true, "result": true, "description": "Webhook was set" }
```

> Option B does not register the command menu. Run Option A as well if you want it, then check which webhook is active with `action=info`.

### Option C: command line

```bash
npm run webhook:set -- --url https://YOUR-APP.vercel.app
npm run webhook:info
npm run webhook:delete
```

Reads `BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` from your environment or a local `.env` file.

### Common mistakes

- ❌ `url=…/setup?secret=…`: `/setup` is an installer for your browser, not a webhook.
- ❌ Leaving `YOUR_NEW_BOT_TOKEN` or `<BOT_TOKEN>` in the link: it is a placeholder.
- ❌ Different secrets in Vercel and in `secret_token=`: they must match exactly.
- ❌ Forgetting to redeploy after changing environment variables.

---

## Commands

| Command | Description |
| --- | --- |
| `/start` | Welcome banner and quick-start buttons |
| `/help` | List all commands |
| `/new` | Start a fresh conversation (clears memory) |
| `/settings` | Panel for persona, language and memory |
| `/persona [name]` | `coder`, `teacher`, `writer`, `analyst`, `concise`, `friend`, `default` |
| `/lang [language]` | For example `/lang Bangla` or `/lang auto` |
| `/model` | Shows the single model in use |
| `/translate <language> <text>` | Translate text, or reply to a message with `/translate French` |
| `/summarize <text>` | Bullet summary and TL;DR, or reply to a message |
| `/status` | Bot health and your current setup |
| `/ping` | Latency check |
| `/id` | Your Telegram user and chat IDs |
| `/privacy` | What is stored and why |
| `/forget` | Delete your stored settings and memory |
| `/about` | Version and runtime info |
| `/stats` *(admin)* | Users, replies and command counters |
| `/broadcast <text>` *(admin)* | Message every user who has chatted with the bot |

---

## Customization

- **Name, tagline, version**: `lib/config.js` (`BOT` object).
- **System prompt**: set `SYSTEM_PROMPT` in Vercel, or edit `DEFAULT_SYSTEM_PROMPT` in `lib/config.js`.
- **Personas and languages**: `lib/personas.js`.
- **Command menu and messages**: `lib/ui.js`.
- **Model**: the bot uses `openrouter/free` only. To use a different single model, set `MODEL`, for example `MODEL=meta-llama/llama-3.3-70b-instruct:free`. The old `MODELS` list is no longer used.

---

## Local development

Requires Node.js 18 or newer. There are no dependencies to install.

```bash
cp .env.example .env     # fill in your values
npm test                 # run the automated tests
npm run check            # syntax check of the API routes
```

To test with real Telegram updates, deploy to Vercel (or use a tunnel) and register the webhook with one of the options above.

---

## Project structure

```
.
├── api/
│   ├── bot.js          # Telegram webhook handler
│   ├── webhook.js      # alias of bot.js (/api/webhook)
│   ├── setup.js        # one-click webhook installer
│   └── health.js       # health check
├── lib/
│   ├── config.js       # constants and environment loading
│   ├── handler.js      # commands and update logic
│   ├── openrouter.js   # AI calls (single model, retries, time budget)
│   ├── telegram.js     # Telegram API client
│   ├── store.js        # Redis / in-memory storage
│   ├── format.js       # Markdown to Telegram HTML
│   ├── personas.js     # personas and languages
│   ├── ui.js           # messages, buttons, command menu
│   └── http.js         # request helpers
├── .env.example        # template for local settings
├── public/             # landing page and assets
├── scripts/            # webhook CLI, asset builder
├── tests/              # automated tests
├── docs/               # README images
├── vercel.json         # routes and function settings
└── package.json
```

---

## Security

- 🔑 **Never commit or share your bot token.** If it leaks, open @BotFather, send `/revoke`, pick the bot, then put the new token in Vercel (`BOT_TOKEN`) and redeploy.
- 🔒 Use a **long random** `TELEGRAM_WEBHOOK_SECRET`, not a short word. It protects both the webhook and `/setup`.
- Keep real values in Vercel environment variables or a local `.env`, which must stay out of Git.
- Use `ALLOWED_USER_IDS` to make the bot private, and `ADMIN_IDS` to limit admin commands.
- Do not paste links containing your token into chats, issues or screenshots.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `/setup` says `401 Unauthorized` | The `secret=` in the link does not match `TELEGRAM_WEBHOOK_SECRET`, or you did not redeploy |
| `Missing environment variables` | Add `BOT_TOKEN` and `OPENROUTER_API_KEY`, then redeploy |
| Bot does not reply | Open `…/setup?secret=…&action=info`. `url` must end in `/webhook` or `/api/webhook`, and `last_error_message` should be empty |
| Telegram error `404 Not Found` | Token is wrong or has been revoked |
| Webhook returns `401` or `403` | Secret mismatch between Vercel and `secret_token=` |
| Vercel login page appears | Turn off Deployment Protection for production, or use your public production domain |
| Answers are slow or fail | Free models rate-limit often. The bot retries 3 times; the free daily quota may be used up. Adding a few credits to OpenRouter raises the limits |
| Memory resets | Add Upstash Redis (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) |
| Bot ignores group messages | Mention the bot (`@yourbot`) or reply to one of its messages |

---

## License

MIT. See [LICENSE](LICENSE).
