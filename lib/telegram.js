// Minimal Telegram Bot API client (fetch only, zero dependencies).
import { BOT } from "./config.js";
import { markdownToTelegramHtml, splitIntoChunks } from "./format.js";

export class TelegramError extends Error {
  constructor(method, status, body) {
    super(`Telegram ${method} failed: ${body?.description || status}`);
    this.method = method;
    this.status = status;
    this.body = body;
  }
}

export function createTelegram(token, fetchImpl = fetch) {
  const base = `${BOT.telegramApiBase}/bot${token}`;

  async function call(method, payload = {}, { retries = 1 } = {}) {
    const res = await fetchImpl(`${base}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) return body.result;

    // honour flood-control once
    const wait = body?.parameters?.retry_after;
    if (res.status === 429 && wait && wait <= 5 && retries > 0) {
      await new Promise((r) => setTimeout(r, wait * 1000 + 100));
      return call(method, payload, { retries: retries - 1 });
    }
    throw new TelegramError(method, res.status, body);
  }

  /** Sends text as HTML (converted from Markdown); falls back to plain text if Telegram rejects it. */
  async function sendMessage(chatId, text, options = {}) {
    const { replyTo, keyboard, markdown = true } = options;
    const base = {
      chat_id: chatId,
      disable_web_page_preview: true,
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    };
    try {
      if (!markdown) throw new Error("plain");
      const html = markdownToTelegramHtml(text);
      if (html.length > 4096) throw new Error("plain"); // too long once converted: send as plain text instead
      return await call("sendMessage", { ...base, text: html, parse_mode: "HTML" });
    } catch (error) {
      if (error instanceof TelegramError && error.status !== 400) throw error;
      return call("sendMessage", { ...base, text: text.length > 4096 ? text.slice(0, 4095) + "…" : text });
    }
  }

  /** Sends a long answer as several messages. The inline keyboard is attached to the last one. */
  async function sendLong(chatId, text, options = {}) {
    const chunks = splitIntoChunks(text, BOT.maxChunkLength);
    let last;
    for (let i = 0; i < chunks.length; i++) {
      last = await sendMessage(chatId, chunks[i], {
        ...options,
        replyTo: i === 0 ? options.replyTo : undefined,
        keyboard: i === chunks.length - 1 ? options.keyboard : undefined,
      });
    }
    return last;
  }

  async function editMessage(chatId, messageId, text, keyboard) {
    const common = {
      chat_id: chatId,
      message_id: messageId,
      disable_web_page_preview: true,
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    };
    try {
      return await call("editMessageText", { ...common, text: markdownToTelegramHtml(text), parse_mode: "HTML" });
    } catch (error) {
      if (error instanceof TelegramError && /not modified/i.test(error.body?.description || "")) return null;
      if (error instanceof TelegramError && error.status !== 400) throw error;
      try {
        return await call("editMessageText", { ...common, text });
      } catch (inner) {
        if (/not modified/i.test(inner.body?.description || "")) return null;
        throw inner;
      }
    }
  }

  async function sendPhoto(chatId, photo, caption, keyboard) {
    const common = {
      chat_id: chatId,
      photo,
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    };
    try {
      return await call("sendPhoto", { ...common, caption: markdownToTelegramHtml(caption), parse_mode: "HTML" });
    } catch {
      try {
        return await call("sendPhoto", { ...common, caption });
      } catch {
        return null;
      }
    }
  }

  return {
    call,
    sendMessage,
    sendLong,
    editMessage,
    sendPhoto,
    sendChatAction: (chatId, action = "typing") => call("sendChatAction", { chat_id: chatId, action }).catch(() => null),
    answerCallback: (id, text, alert = false) =>
      call("answerCallbackQuery", { callback_query_id: id, ...(text ? { text, show_alert: alert } : {}) }).catch(() => null),
    getMe: () => call("getMe"),
    setWebhook: (payload) => call("setWebhook", payload),
    deleteWebhook: (dropPending = false) => call("deleteWebhook", { drop_pending_updates: dropPending }),
    getWebhookInfo: () => call("getWebhookInfo"),
    setCommands: (commands, extra = {}) => call("setMyCommands", { commands, ...extra }),
    setDescription: (description) => call("setMyDescription", { description }).catch(() => null),
    setShortDescription: (short_description) => call("setMyShortDescription", { short_description }).catch(() => null),
  };
}
