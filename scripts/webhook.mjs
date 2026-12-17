#!/usr/bin/env node
// CLI helper:  node scripts/webhook.mjs <set|info|delete> [--url https://your-app.vercel.app] [--drop]
// Reads BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET from the environment or a local .env file.
import { readFileSync, existsSync } from "node:fs";
import { createTelegram } from "../lib/telegram.js";
import { BOT_COMMANDS } from "../lib/ui.js";

if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const [action = "info", ...rest] = process.argv.slice(2);
const urlIndex = rest.indexOf("--url");
const baseUrl = (urlIndex >= 0 ? rest[urlIndex + 1] : process.env.PUBLIC_URL || "").replace(/\/+$/, "");
const drop = rest.includes("--drop");
const token = process.env.BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token) {
  console.error("✖ BOT_TOKEN is missing (set it in .env or the environment).");
  process.exit(1);
}

const tg = createTelegram(token);

try {
  if (action === "set") {
    if (!baseUrl.startsWith("https://")) throw new Error("Pass your HTTPS domain: --url https://your-app.vercel.app");
    await tg.setWebhook({
      url: `${baseUrl}/webhook`,
      ...(secret ? { secret_token: secret } : {}),
      allowed_updates: ["message", "callback_query"],
      max_connections: 40,
      drop_pending_updates: drop,
    });
    await tg.setCommands(BOT_COMMANDS);
    console.log(`✔ Webhook set to ${baseUrl}/webhook`);
    console.log(`✔ ${BOT_COMMANDS.length} commands registered`);
  } else if (action === "delete") {
    await tg.deleteWebhook(drop);
    console.log("✔ Webhook deleted");
  }
  const [me, info] = await Promise.all([tg.getMe(), tg.getWebhookInfo()]);
  console.log(`\nBot: @${me.username}`);
  console.log(`Webhook URL: ${info.url || "(none)"}`);
  console.log(`Pending updates: ${info.pending_update_count}`);
  if (info.last_error_message) console.log(`Last error: ${info.last_error_message} (${new Date(info.last_error_date * 1000).toISOString()})`);
} catch (error) {
  console.error("✖", error.message);
  process.exit(1);
}
