// Update pipeline: dedupe -> access control -> rate limit -> commands / AI chat / callbacks.
import { BOT } from "./config.js";
import { friendlyAIError } from "./openrouter.js";
import { truncate } from "./format.js";
import { DEFAULT_SETTINGS, LANGUAGES, PERSONAS, buildSystemPrompt } from "./personas.js";
import { BOT_COMMANDS, answerKeyboard, helpText, settingsView, welcomeText } from "./ui.js";

let cachedMe = null;

/* ───────────────────────── storage helpers ───────────────────────── */

const settingsKey = (userId) => `s:${userId}`;
const historyKey = (chatId) => `h:${chatId}`;

async function loadSettings(store, userId) {
  return { ...DEFAULT_SETTINGS, ...((await store.getJSON(settingsKey(userId))) || {}) };
}
const saveSettings = (store, userId, settings) => store.setJSON(settingsKey(userId), settings, BOT.settingsTtlSeconds);

const loadHistory = async (store, chatId) => (await store.getJSON(historyKey(chatId))) || [];
const saveHistory = (store, chatId, history, env) => {
  let kept = env.memoryMessages > 0 ? history.slice(-env.memoryMessages) : [];
  while (kept.length && kept[0].r !== "u") kept = kept.slice(1); // always start with a user turn
  return store.setJSON(historyKey(chatId), kept, BOT.historyTtlSeconds);
};

async function getBotInfo({ env, store, tg }) {
  if (cachedMe) return cachedMe;
  if (env.botUsername) return (cachedMe = { username: env.botUsername, id: Number(env.botToken.split(":")[0]) });
  const cached = await store.getJSON("bot:me");
  if (cached) return (cachedMe = cached);
  const me = await tg.getMe();
  cachedMe = { username: me.username, id: me.id };
  await store.setJSON("bot:me", cachedMe, 86400);
  return cachedMe;
}

/* ───────────────────────── entry point ───────────────────────── */

export async function handleUpdate(update, deps) {
  const { env, store } = deps;

  if (update?.update_id != null && !(await store.setNX(`upd:${update.update_id}`, 300))) {
    return; // Telegram retried an update we've already processed
  }

  if (update.callback_query) return handleCallback(update.callback_query, deps);

  const message = update.message;
  if (!message || message.from?.is_bot) return;

  const ctx = buildContext(message, deps);
  if (!ctx) return;

  if (env.allowedUserIds.length && !env.allowedUserIds.includes(ctx.userId) && !ctx.isAdmin) {
    if (!ctx.isGroup) await deps.tg.sendMessage(ctx.chatId, "🔒 This bot is private.", { markdown: false });
    return;
  }

  const text = (message.text || message.caption || "").trim();

  // Work out whether the message is addressed to the bot.
  let prompt = text;
  let command = null;
  let args = "";

  if (text.startsWith("/")) {
    const [head, ...rest] = text.split(/\s+/);
    const [name, target] = head.slice(1).split("@");
    if (target) {
      const me = await getBotInfo(deps).catch(() => null);
      if (me && target.toLowerCase() !== me.username.toLowerCase()) return; // meant for another bot
    }
    command = name.toLowerCase();
    args = text.slice(head.length).trim();
  } else if (ctx.isGroup) {
    const me = await getBotInfo(deps).catch(() => null);
    const mentioned = me && new RegExp(`@${me.username}\\b`, "i").test(text);
    const repliedToBot = me && message.reply_to_message?.from?.id === me.id;
    if (!mentioned && !repliedToBot) return;
    prompt = me ? text.replace(new RegExp(`@${me.username}\\b`, "gi"), "").trim() : text;
  }

  if (!ctx.isGroup) await store.sadd("users", ctx.userId);

  // Rate limit (admins exempt)
  if (!ctx.isAdmin) {
    const bucket = Math.floor(Date.now() / 60000);
    const count = await store.incr(`rl:${ctx.userId}:${bucket}`, 70);
    if (count > env.rateLimitPerMinute) {
      if (count === env.rateLimitPerMinute + 1) {
        const secs = 60 - (Math.floor(Date.now() / 1000) % 60);
        await deps.tg.sendMessage(ctx.chatId, `⏳ Slow down a little - limit is ${env.rateLimitPerMinute} messages per minute. Try again in ${secs}s.`, {
          markdown: false,
          replyTo: ctx.isGroup ? message.message_id : undefined,
        });
      }
      return;
    }
  }

  if (command) {
    const handled = await runCommand({ ...ctx, command, args, text }, deps);
    if (handled) {
      await store.incr("stat:commands");
      return;
    }
    if (ctx.isGroup) return; // never answer stray "/something" in groups
    prompt = text; // unknown command in private chat: treat it as normal text
  }

  if (!prompt) {
    if (!ctx.isGroup) {
      await deps.tg.sendMessage(ctx.chatId, "📝 I can read text messages for now. Send me a question, or use /help to see what I can do.", { markdown: false });
    }
    return;
  }

  await runChat({ ...ctx, prompt }, deps);
}

function buildContext(message, deps) {
  const chatId = message.chat?.id;
  const userId = message.from?.id;
  if (!chatId || !userId) return null;
  return {
    message,
    chatId,
    userId,
    firstName: message.from?.first_name || "",
    isGroup: ["group", "supergroup"].includes(message.chat?.type),
    isAdmin: deps.env.adminIds.includes(userId),
    host: deps.host,
  };
}

/* ───────────────────────── AI chat ───────────────────────── */

function withTyping(tg, chatId, work) {
  tg.sendChatAction(chatId, "typing");
  const timer = setInterval(() => tg.sendChatAction(chatId, "typing"), 4500);
  return work().finally(() => clearInterval(timer));
}

function repliedContext(message) {
  const quoted = message.reply_to_message;
  if (!quoted || quoted.from?.is_bot) return "";
  const text = quoted.text || quoted.caption;
  return text ? `(Replying to this earlier message: "${truncate(text, 600)}")\n` : "";
}

async function runChat(ctx, deps, { regen = false } = {}) {
  const { env, store, tg } = deps;
  const { chatId, userId, isGroup, message } = ctx;
  const settings = await loadSettings(store, userId);
  const memoryOn = settings.memory && env.memoryMessages > 0;

  let userText = ctx.prompt;
  if (userText.length > BOT.maxInputLength) userText = userText.slice(0, BOT.maxInputLength) + "\n[message truncated]";

  let history = memoryOn ? await loadHistory(store, chatId) : [];
  if (regen) history = history.slice(0, -2); // drop the answer being replaced; only saved if the new one succeeds
  const tagged = (isGroup ? `[${ctx.firstName || "User"}]: ` : "") + (regen ? "" : repliedContext(message || {})) + userText;

  const messages = [
    {
      role: "system",
      content: buildSystemPrompt({
        base: env.systemPrompt,
        persona: settings.persona,
        language: settings.language,
        userName: ctx.firstName,
        isGroup,
      }),
    },
    ...history.map((h) => ({ role: h.r === "u" ? "user" : "assistant", content: h.c })),
    { role: "user", content: tagged },
  ];

  try {
    const result = await withTyping(tg, chatId, () =>
      deps.ai({
        apiKey: env.openRouterApiKey,
        model: env.model,
        messages,
        referer: ctx.host ? `https://${ctx.host}` : "https://vercel.app",
      })
    );

    await tg.sendLong(chatId, result.text, {
      replyTo: isGroup ? message?.message_id : undefined,
      keyboard: memoryOn && !isGroup ? answerKeyboard() : undefined,
    });

    if (memoryOn) {
      history.push({ r: "u", c: truncate(tagged, BOT.memoryItemMaxLength) }, { r: "a", c: truncate(result.text, BOT.memoryItemMaxLength) });
      await saveHistory(store, chatId, history, env);
    }
    await store.incr("stat:messages");
  } catch (error) {
    console.error("[handler] chat failed:", error?.kind || "", error?.message || error);
    await tg.sendMessage(chatId, friendlyAIError(error), { markdown: false, replyTo: isGroup ? message?.message_id : undefined });
  }
}

/** One-shot AI helper (no memory) used by /translate and /summarize. */
async function oneShot(ctx, deps, system, user) {
  const { env, tg, store } = deps;
  try {
    const result = await withTyping(tg, ctx.chatId, () =>
      deps.ai({
        apiKey: env.openRouterApiKey,
        model: env.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: truncate(user, BOT.maxInputLength) },
        ],
        temperature: 0.3,
        referer: ctx.host ? `https://${ctx.host}` : "https://vercel.app",
      })
    );
    await tg.sendLong(ctx.chatId, result.text, { replyTo: ctx.isGroup ? ctx.message.message_id : undefined });
    await store.incr("stat:messages");
  } catch (error) {
    console.error("[handler] oneShot failed:", error?.message || error);
    await tg.sendMessage(ctx.chatId, friendlyAIError(error), { markdown: false, replyTo: ctx.isGroup ? ctx.message.message_id : undefined });
  }
}

/* ───────────────────────── commands ───────────────────────── */

async function runCommand(ctx, deps) {
  const { env, store, tg } = deps;
  const { chatId, userId, args, message } = ctx;
  const say = (text, options) => tg.sendMessage(chatId, text, { replyTo: ctx.isGroup ? message.message_id : undefined, ...options });

  switch (ctx.command) {
    case "start": {
      const caption = welcomeText(ctx.firstName);
      const keyboard = [[{ text: "⚙️ Settings", callback_data: "s:main" }, { text: "📖 Help", callback_data: "help" }]];
      const photoUrl = env.welcomeImageUrl || (ctx.host && !/localhost|127\.0\.0\.1/.test(ctx.host) ? `https://${ctx.host}${BOT.welcomeAssetPath}` : "");
      const sent = photoUrl ? await tg.sendPhoto(chatId, photoUrl, caption, keyboard) : null;
      if (!sent) await say(caption, { keyboard });
      return true;
    }

    case "help":
      await say(helpText(ctx.isAdmin));
      return true;

    case "about":
      await say(
        [
          `ℹ️ *About ${BOT.name}*`,
          `_${BOT.tagline}_`,
          "",
          `Version: ${BOT.version}`,
          "Runtime: Vercel Serverless Functions",
          "AI gateway: OpenRouter",
          `Model: \`${env.model}\``,
          `Storage: ${store.mode}`,
        ].join("\n")
      );
      return true;

    case "id":
      await say(`🆔 User ID: \`${userId}\`\nChat ID: \`${chatId}\``);
      return true;

    case "ping": {
      const t0 = Date.now();
      const sent = await say("🏓 Pong...", { markdown: false });
      if (sent?.message_id) await tg.editMessage(chatId, sent.message_id, `🏓 Pong! Telegram round-trip: ${Date.now() - t0} ms`);
      return true;
    }

    case "status": {
      const settings = await loadSettings(store, userId);
      const history = await loadHistory(store, chatId);
      const persona = PERSONAS[settings.persona] || PERSONAS.default;
      await say(
        [
          `✅ *${BOT.name} is online* (v${BOT.version})`,
          `🧠 Model: \`${env.model}\``,
          `🎭 Persona: ${persona.emoji} ${persona.label}`,
          `🌐 Language: ${settings.language}`,
          `💾 Memory: ${settings.memory ? `ON (${Math.floor(history.length / 2)} exchanges stored)` : "OFF"}`,
          `🗄 Storage: ${store.mode}`,
          `⏱ Rate limit: ${env.rateLimitPerMinute}/min`,
        ].join("\n")
      );
      return true;
    }

    case "new":
    case "reset":
    case "clear":
      await store.del(historyKey(chatId));
      await say("🧹 Fresh start! I've cleared our conversation memory.");
      return true;

    case "settings": {
      const view = settingsView("main", { settings: await loadSettings(store, userId), env });
      await say(view.text, { keyboard: view.keyboard });
      return true;
    }

    case "persona": {
      const settings = await loadSettings(store, userId);
      const wanted = args.toLowerCase().split(/\s+/)[0];
      const persona = Object.values(PERSONAS).find((p) => p.id === wanted || p.label.toLowerCase() === wanted);
      if (persona) {
        await saveSettings(store, userId, { ...settings, persona: persona.id });
        await say(`${persona.emoji} Persona set to *${persona.label}*.`);
      } else {
        const view = settingsView("persona", { settings, env });
        await say(view.text, { keyboard: view.keyboard });
      }
      return true;
    }

    case "lang":
    case "language": {
      const settings = await loadSettings(store, userId);
      if (!args) {
        const view = settingsView("lang", { settings, env });
        await say(view.text, { keyboard: view.keyboard });
        return true;
      }
      const language = args.toLowerCase() === "auto" ? "auto" : truncate(args.replace(/[^\p{L}\p{M}\p{N} ()-]/gu, "").trim(), 40) || "English";
      await saveSettings(store, userId, { ...settings, language });
      await say(language === "auto" ? "🌐 I'll reply in the language you write in." : `🌐 Reply language set to *${language}*.`);
      return true;
    }

    case "model":
      await say(`🧠 I use a single AI model: \`${env.model}\`.\nOpenRouter's free router picks an available free model for every answer.`);
      return true;

    case "translate": {
      const quoted = message.reply_to_message?.text || message.reply_to_message?.caption || "";
      const [target, ...restWords] = args.split(/\s+/).filter(Boolean);
      const body = quoted && !restWords.length ? quoted : restWords.join(" ");
      if (!target || !body) {
        await say("🌍 Usage: `/translate <language> <text>`\nOr reply to a message with `/translate Bangla`.");
        return true;
      }
      await oneShot(
        ctx,
        deps,
        `You are a professional translator. Translate the user's text into ${target}. Output only the translation, preserving meaning, tone and formatting.`,
        body
      );
      return true;
    }

    case "summarize":
    case "summary":
    case "tldr": {
      const quoted = message.reply_to_message?.text || message.reply_to_message?.caption || "";
      const body = args || quoted;
      if (!body) {
        await say("📝 Usage: `/summarize <text>` or reply to a long message with `/summarize`.");
        return true;
      }
      const settings = await loadSettings(store, userId);
      await oneShot(
        ctx,
        deps,
        `Summarize the user's text in 3-6 short bullet points, then add a one-line "TL;DR". Keep the original language unless told otherwise. Reply language preference: ${settings.language}.`,
        body
      );
      return true;
    }

    case "privacy":
      await say(
        [
          "🔐 *Privacy*",
          "• Your messages are sent to OpenRouter and the selected AI model to generate replies.",
          `• To keep context, the last ${env.memoryMessages} messages of a chat are stored for 7 days (${store.mode}).`,
          "• Your settings (persona, language, model) are stored with your Telegram user ID.",
          "• Use /new to clear conversation memory, or /forget to delete everything stored about you.",
          "• Don't share passwords or sensitive personal data in chat.",
        ].join("\n")
      );
      return true;

    case "forget":
      await Promise.all([store.del(historyKey(chatId)), store.del(settingsKey(userId)), store.srem("users", userId)]);
      await say("🗑 Done. Your settings and conversation memory have been deleted.");
      return true;

    case "stats": {
      if (!ctx.isAdmin) return false;
      const [users, messages, commands] = await Promise.all([store.scard("users"), store.getCount("stat:messages"), store.getCount("stat:commands")]);
      await say(
        [`📈 *${BOT.name} stats*`, `Users: ${users}`, `AI replies: ${messages}`, `Commands: ${commands}`, `Storage: ${store.mode}`].join("\n") +
          (store.mode === "memory" ? "\n\n⚠️ Memory mode: numbers reset on cold starts. Add Upstash Redis for lasting stats." : "")
      );
      return true;
    }

    case "broadcast": {
      if (!ctx.isAdmin) return false;
      if (!args) {
        await say("📣 Usage: `/broadcast <message>`");
        return true;
      }
      const ids = await store.smembers("users");
      const started = Date.now();
      let sent = 0;
      let failed = 0;
      for (const id of ids) {
        if (Date.now() - started > 48_000) break;
        try {
          await tg.sendMessage(Number(id), args);
          sent++;
        } catch (error) {
          failed++;
          if (error?.status === 403) await store.srem("users", id); // user blocked the bot
        }
        await new Promise((r) => setTimeout(r, 40));
      }
      const left = ids.length - sent - failed;
      await say(`📣 Broadcast finished. Sent: ${sent}, failed: ${failed}${left > 0 ? `, not reached (time limit): ${left}` : ""}.`, { markdown: false });
      return true;
    }

    default:
      return false;
  }
}

/* ───────────────────────── inline keyboard callbacks ───────────────────────── */

async function handleCallback(cb, deps) {
  const { env, store, tg } = deps;
  const message = cb.message;
  const userId = cb.from?.id;
  const chatId = message?.chat?.id;
  if (!userId || !chatId) return tg.answerCallback(cb.id);

  const isAdmin = env.adminIds.includes(userId);
  if (env.allowedUserIds.length && !env.allowedUserIds.includes(userId) && !isAdmin) return tg.answerCallback(cb.id, "🔒 Private bot", true);

  const data = cb.data || "";
  const settings = await loadSettings(store, userId);
  const redraw = async (view = "main", next = settings) => {
    const v = settingsView(view, { settings: next, env });
    await tg.editMessage(chatId, message.message_id, v.text, v.keyboard);
  };

  if (data.startsWith("s:")) {
    await tg.answerCallback(cb.id);
    return redraw(data.slice(2));
  }

  if (data.startsWith("p:")) {
    const persona = PERSONAS[data.slice(2)];
    if (!persona) return tg.answerCallback(cb.id);
    const next = { ...settings, persona: persona.id };
    await saveSettings(store, userId, next);
    await tg.answerCallback(cb.id, `${persona.emoji} ${persona.label}`);
    return redraw("main", next);
  }

  if (data.startsWith("l:")) {
    const language = LANGUAGES[Number(data.slice(2))];
    if (!language) return tg.answerCallback(cb.id);
    const next = { ...settings, language: language.id };
    await saveSettings(store, userId, next);
    await tg.answerCallback(cb.id, language.label);
    return redraw("main", next);
  }

  if (data === "mem") {
    const next = { ...settings, memory: !settings.memory };
    await saveSettings(store, userId, next);
    await tg.answerCallback(cb.id, next.memory ? "Memory ON" : "Memory OFF");
    return redraw("main", next);
  }

  if (data === "reset") {
    await store.del(historyKey(chatId));
    return tg.answerCallback(cb.id, "🧹 Memory cleared", false);
  }

  if (data === "help") {
    await tg.answerCallback(cb.id);
    return tg.sendMessage(chatId, helpText(isAdmin));
  }

  if (data === "regen") {
    const history = await loadHistory(store, chatId);
    const lastUser = history.length >= 2 && history.at(-2).r === "u" && history.at(-1).r === "a" ? history.at(-2) : null;
    if (!lastUser) return tg.answerCallback(cb.id, "Nothing to regenerate yet", true);

    const bucket = Math.floor(Date.now() / 60000);
    if (!isAdmin && (await store.incr(`rl:${userId}:${bucket}`, 70)) > env.rateLimitPerMinute) {
      return tg.answerCallback(cb.id, "⏳ Slow down a little", true);
    }
    await tg.answerCallback(cb.id, "🔄 Regenerating...");
    return runChat(
      { message, chatId, userId, firstName: cb.from?.first_name || "", isGroup: false, isAdmin, host: deps.host, prompt: lastUser.c },
      deps,
      { regen: true }
    );
  }

  return tg.answerCallback(cb.id);
}

export { BOT_COMMANDS };
