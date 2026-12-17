// One-click webhook installer.
//   https://<your-domain>/setup?secret=<TELEGRAM_WEBHOOK_SECRET>              -> register webhook + menu
//   https://<your-domain>/setup?secret=...&action=info                        -> webhook diagnostics
//   https://<your-domain>/setup?secret=...&action=delete                      -> remove webhook
//   add &drop=1 to also discard pending updates
import { BOT, loadEnv, missingEnv } from "../lib/config.js";
import { getHost, safeEqual } from "../lib/http.js";
import { createTelegram } from "../lib/telegram.js";
import { BOT_COMMANDS } from "../lib/ui.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const env = loadEnv();

  if (!env.webhookSecret) {
    return res.status(403).json({
      ok: false,
      error: "Set TELEGRAM_WEBHOOK_SECRET in your environment variables first (A-Z a-z 0-9 _ -), restart the server, then open this URL again.",
    });
  }
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(env.webhookSecret)) {
    return res.status(400).json({ ok: false, error: "TELEGRAM_WEBHOOK_SECRET may only contain A-Z a-z 0-9 _ - (max 256 chars)." });
  }

  const provided = req.query?.secret || req.headers["x-setup-secret"];
  if (!safeEqual(provided, env.webhookSecret)) {
    return res.status(401).json({ ok: false, error: "Unauthorized: wrong or missing ?secret=" });
  }

  const missing = missingEnv(env);
  if (missing.length) return res.status(500).json({ ok: false, error: `Missing environment variables: ${missing.join(", ")}` });

  const tg = createTelegram(env.botToken);
  const action = String(req.query?.action || "set").toLowerCase();
  const drop = ["1", "true", "yes"].includes(String(req.query?.drop || "").toLowerCase());

  try {
    if (action === "info") {
      const [me, info] = await Promise.all([tg.getMe(), tg.getWebhookInfo()]);
      return res.status(200).json({ ok: true, bot: `@${me.username}`, webhook: info });
    }

    if (action === "delete") {
      await tg.deleteWebhook(drop);
      return res.status(200).json({ ok: true, message: "Webhook deleted", droppedPendingUpdates: drop });
    }

    // Prefer the stable production domain over the (possibly protected) per-deployment URL.
    const base = env.publicUrl || `https://${getHost(req)}`;
    const url = `${base}/webhook`;

    await tg.setWebhook({
      url,
      secret_token: env.webhookSecret,
      allowed_updates: ["message", "callback_query"],
      max_connections: 40,
      drop_pending_updates: drop,
    });
    await tg.setCommands(BOT_COMMANDS);
    await tg.setShortDescription(`${BOT.name} - ${BOT.tagline}`);
    await tg.setDescription(`${BOT.name} is a fast AI assistant with memory, personas and multi-language replies. Press START to begin.`);

    const [me, info] = await Promise.all([tg.getMe(), tg.getWebhookInfo()]);
    return res.status(200).json({
      ok: true,
      message: `Webhook installed for @${me.username}`,
      webhookUrl: url,
      commandsRegistered: BOT_COMMANDS.length,
      pendingUpdates: info.pending_update_count,
      lastError: info.last_error_message || null,
      next: "Open Telegram and send /start to your bot.",
    });
  } catch (error) {
    console.error("[setup] failed:", error);
    return res.status(502).json({ ok: false, error: error?.message || "Telegram API call failed" });
  }
}
