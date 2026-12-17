// OpenRouter client for a single model (default: openrouter/free).
// Free models rate-limit and hiccup often, so transient failures are retried on the same model
// with a short back-off, inside a global time budget that fits Vercel's 60 s function limit.
import { BOT } from "./config.js";
import { stripThinking } from "./format.js";

export class AIError extends Error {
  /** kind: auth | credits | quota | bad_request | unavailable | empty | timeout */
  constructor(kind, message, status) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Maps an HTTP status (+ response text) to an AIError. `retry` tells whether another attempt can help. */
function classify(status, detail = "") {
  if (status === 401 || status === 403) return { error: new AIError("auth", "OpenRouter rejected the API key", status), retry: false };
  if (status === 402) return { error: new AIError("credits", "OpenRouter credits exhausted", status), retry: false };
  if (status === 429 && /per-day|per_day|daily/i.test(detail)) {
    return { error: new AIError("quota", "Daily free-model limit reached", status), retry: false };
  }
  if (status === 400 || status === 413 || status === 422) {
    return { error: new AIError("bad_request", `HTTP ${status}`, status), retry: false };
  }
  return { error: new AIError("unavailable", `HTTP ${status}`, status), retry: true }; // 408/404/429/5xx
}

function extractText(content) {
  if (Array.isArray(content)) return stripThinking(content.map((part) => (typeof part === "string" ? part : part?.text || "")).join(""));
  return stripThinking(typeof content === "string" ? content : "");
}

export async function complete({
  apiKey,
  model,
  messages,
  referer = "https://vercel.app",
  temperature = BOT.temperature,
  maxTokens = BOT.maxTokens,
  budgetMs = BOT.totalBudgetMs,
  attemptTimeoutMs = BOT.attemptTimeoutMs,
  maxAttempts = BOT.maxAttempts,
  backoffMs = 1200,
  fetchImpl = fetch,
}) {
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);
  let lastError = new AIError("unavailable", "No attempt was made");
  let attempts = 0;

  while (attempts < maxAttempts && left() >= 2500) {
    attempts++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, Math.min(left(), attemptTimeoutMs)));
    let retryAfterMs = 0;

    try {
      const res = await fetchImpl(BOT.openRouterEndpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": referer,
          "X-Title": BOT.name,
        },
        body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        console.error(`[openrouter] ${model} attempt ${attempts} -> HTTP ${res.status} ${detail}`);
        const { error, retry } = classify(res.status, detail);
        if (!retry) throw error;
        lastError = error;
        const header = Number(res.headers?.get?.("retry-after"));
        if (Number.isFinite(header) && header > 0) retryAfterMs = Math.min(header * 1000, 4000);
      } else {
        const data = await res.json();
        if (data?.error) {
          // OpenRouter can answer HTTP 200 with an error object in the body.
          const status = Number(data.error.code) || 502;
          console.error(`[openrouter] ${model} attempt ${attempts} -> body error ${status} ${String(data.error.message || "").slice(0, 200)}`);
          const { error, retry } = classify(status, JSON.stringify(data.error));
          if (!retry) throw error;
          lastError = error;
        } else {
          const text = extractText(data?.choices?.[0]?.message?.content);
          if (text) {
            return { text, model: data?.model || model, requested: model, attempts, ms: Date.now() - started, usage: data?.usage || null };
          }
          lastError = new AIError("empty", "Empty completion");
        }
      }
    } catch (error) {
      if (error instanceof AIError && !["unavailable", "empty", "timeout"].includes(error.kind)) throw error; // auth, credits, quota, bad_request
      if (error instanceof AIError) lastError = error;
      else lastError = error?.name === "AbortError" ? new AIError("timeout", "Model timed out") : new AIError("unavailable", error?.message || "Network error");
    } finally {
      clearTimeout(timer);
    }

    // Back off before the next attempt, but never past the budget.
    const wait = Math.min(retryAfterMs || backoffMs * attempts, Math.max(0, left() - 2500));
    if (attempts < maxAttempts && wait > 0) await sleep(wait);
  }
  throw lastError;
}

export function friendlyAIError(error) {
  switch (error?.kind) {
    case "auth":
      return "⚠️ The AI provider rejected the API key. The bot owner needs to check `OPENROUTER_API_KEY`.";
    case "credits":
      return "⚠️ The AI provider has no credits left. Please try again later.";
    case "quota":
      return "📊 The free AI quota for today has been used up. Please try again later.";
    case "bad_request":
      return "⚠️ The AI could not process that message. Try shortening or rephrasing it, or use /new to start fresh.";
    case "timeout":
      return "⏱ The AI took too long to answer. Try a shorter question, or retry in a moment.";
    case "empty":
      return "🤔 The AI returned an empty answer. Please rephrase and try again.";
    default:
      return "😕 The free AI is busy right now (free models rate-limit often). Please retry in a few seconds.";
  }
}
