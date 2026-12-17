// GET /health  ->  safe, secret-free health check used by the landing page and uptime monitors.
import { BOT, loadEnv } from "../lib/config.js";

export default function handler(req, res) {
  const env = loadEnv();
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    ok: true,
    bot: BOT.name,
    version: BOT.version,
    time: new Date().toISOString(),
    configured: {
      botToken: Boolean(env.botToken),
      openRouterApiKey: Boolean(env.openRouterApiKey),
      webhookSecret: Boolean(env.webhookSecret),
      memoryStore: Boolean(env.redisUrl && env.redisToken),
    },
    model: env.model,
  });
}
