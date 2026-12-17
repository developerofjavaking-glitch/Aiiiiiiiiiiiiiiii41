// Central configuration: constants + environment loading.

export const BOT = Object.freeze({
  name: "Boom AI",
  version: "4.1.0",
  tagline: "next layer AI for properties",
  telegramApiBase: "https://api.telegram.org",
  openRouterEndpoint: "https://openrouter.ai/api/v1/chat/completions",
  welcomeAssetPath: "/assets/welcome.png",
  maxChunkLength: 3300, // raw markdown chars per Telegram message (HTML tags add overhead)
  maxInputLength: 6000, // user prompt cap
  memoryItemMaxLength: 2000, // each stored history item is trimmed to this
  historyTtlSeconds: 60 * 60 * 24 * 7,
  settingsTtlSeconds: 60 * 60 * 24 * 365,
  attemptTimeoutMs: 24_000, // per attempt
  maxAttempts: 3, // tries on the single model (free models rate-limit often)
  totalBudgetMs: 52_000, // whole AI call incl. retries (Vercel maxDuration is 60s)
  temperature: 0.7,
  maxTokens: 2048,
});

// The bot uses exactly one model: OpenRouter's free router, which picks a free model for each request.
export const DEFAULT_MODEL = "openrouter/free";

export const DEFAULT_SYSTEM_PROMPT = `
You are Boom AI, a sharp, reliable, and helpful AI assistant on Telegram.

Identity & Language:
- Your name is Boom AI. Always identify as Boom AI if asked who you are.
- Follow the language instruction given below. Default to clear, natural English.

Response Standards:
- Lead with a clear, direct answer before adding supporting details.
- Keep explanations structured using short paragraphs, bullet points, or code blocks where helpful.
- Telegram chat is the medium: avoid huge walls of text and avoid Markdown tables.
- Be accurate and practical; state key assumptions briefly if a request is ambiguous.
- Never invent facts, URLs, or capabilities; admit uncertainty plainly when needed.
`.trim();

const toInt = (value, fallback, min, max) => {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

const toIdList = (value) =>
  String(value || "")
    .split(/[,\s]+/)
    .map((v) => v.trim())
    .filter((v) => /^-?\d+$/.test(v))
    .map(Number);


export function loadEnv(source = process.env) {
  const get = (k) => (source[k] ?? "").toString().trim();
  return {
    botToken: get("BOT_TOKEN"),
    openRouterApiKey: get("OPENROUTER_API_KEY"),
    webhookSecret: get("TELEGRAM_WEBHOOK_SECRET"),
    redisUrl: (get("UPSTASH_REDIS_REST_URL") || get("KV_REST_API_URL")).replace(/\/+$/, ""),
    redisToken: get("UPSTASH_REDIS_REST_TOKEN") || get("KV_REST_API_TOKEN"),
    adminIds: toIdList(get("ADMIN_IDS")),
    allowedUserIds: toIdList(get("ALLOWED_USER_IDS")),
    model: get("MODEL") || DEFAULT_MODEL,
    rateLimitPerMinute: toInt(get("RATE_LIMIT_PER_MINUTE"), 12, 1, 600),
    memoryMessages: Math.floor(toInt(get("MEMORY_MESSAGES"), 12, 0, 40) / 2) * 2, // whole user+assistant pairs
    systemPrompt: get("SYSTEM_PROMPT") || DEFAULT_SYSTEM_PROMPT,
    welcomeImageUrl: get("WELCOME_IMAGE_URL"),
    botUsername: get("BOT_USERNAME").replace(/^@/, ""),
    publicUrl: (get("PUBLIC_URL") || get("APP_URL") || (get("VERCEL_PROJECT_PRODUCTION_URL") ? `https://${get("VERCEL_PROJECT_PRODUCTION_URL")}` : "")).replace(/\/+$/, ""),
  };
}

export function missingEnv(env) {
  const missing = [];
  if (!env.botToken) missing.push("BOT_TOKEN");
  if (!env.openRouterApiKey) missing.push("OPENROUTER_API_KEY");
  return missing;
}
