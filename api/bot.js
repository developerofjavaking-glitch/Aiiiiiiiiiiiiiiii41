// Telegram webhook endpoint  ->  POST /webhook  (rewritten to /api/bot)
import { BOT, loadEnv, missingEnv } from "../lib/config.js";
import { handleUpdate } from "../lib/handler.js";
import { getHost, readBody, safeEqual } from "../lib/http.js";
import { complete } from "../lib/openrouter.js";
import { createStore } from "../lib/store.js";
import { createTelegram } from "../lib/telegram.js";

export default async function handler(req, res) {
  const env = loadEnv();

  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      bot: BOT.name,
      version: BOT.version,
      status: "online",
      model: env.model,
      storage: env.redisUrl && env.redisToken ? "upstash-redis" : "memory",
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const missing = missingEnv(env);
  if (missing.length) {
    console.error(`[${BOT.name}] Missing environment variables: ${missing.join(", ")}`);
    return res.status(500).json({ ok: false, error: "Server configuration incomplete" });
  }

  if (env.webhookSecret && !safeEqual(req.headers["x-telegram-bot-api-secret-token"], env.webhookSecret)) {
    return res.status(401).json({ ok: false, error: "Invalid webhook secret token" });
  }

  const update = readBody(req);
  if (!update || typeof update !== "object") {
    return res.status(200).json({ ok: true });
  }

  try {
    await handleUpdate(update, {
      env,
      store: createStore(env),
      tg: createTelegram(env.botToken),
      ai: complete,
      host: getHost(req),
    });
  } catch (error) {
    // Always answer 200 so Telegram doesn't retry the same update forever.
    console.error(`[${BOT.name}] Unhandled error:`, error);
  }

  return res.status(200).json({ ok: true });
}
