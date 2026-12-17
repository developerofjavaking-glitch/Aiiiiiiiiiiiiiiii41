import test from "node:test";
import assert from "node:assert/strict";
import botHandler from "../api/bot.js";
import { resetMemoryStore } from "../lib/store.js";

const res = () => {
  const r = { code: 0, body: null, status: (c) => ((r.code = c), r), json: (b) => ((r.body = b), r) };
  return r;
};

test("webhook route: secret check, then a full update through mocked Telegram + OpenRouter", async () => {
  resetMemoryStore();
  Object.assign(process.env, { BOT_TOKEN: "111:abc", OPENROUTER_API_KEY: "k", TELEGRAM_WEBHOOK_SECRET: "s3cret", BOT_USERNAME: "boom_bot" });
  const realFetch = globalThis.fetch;
  const telegram = [];
  let orBody;
  globalThis.fetch = async (url, init) => {
    const json = (b) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b) });
    if (String(url).includes("openrouter.ai")) {
      orBody = JSON.parse(init.body);
      return json({ model: "some/free-model", choices: [{ message: { content: "**Hello** from the bot" } }] });
    }
    telegram.push({ method: String(url).split("/").pop(), body: JSON.parse(init.body) });
    return json({ ok: true, result: { message_id: 1 } });
  };
  try {
    const update = { update_id: 1, message: { message_id: 1, text: "hi", chat: { id: 5, type: "private" }, from: { id: 5, first_name: "A" } } };

    const denied = res();
    await botHandler({ method: "POST", headers: { "x-telegram-bot-api-secret-token": "wrong" }, body: update }, denied);
    assert.equal(denied.code, 401);

    const ok = res();
    await botHandler({ method: "POST", headers: { "x-telegram-bot-api-secret-token": "s3cret", host: "x.vercel.app" }, body: update }, ok);
    assert.equal(ok.code, 200);
    assert.equal(orBody.model, "openrouter/free");
    const sent = telegram.find((t) => t.method === "sendMessage");
    assert.equal(sent.body.text, "<b>Hello</b> from the bot");
    assert.ok(sent.body.reply_markup.inline_keyboard[0].some((b) => b.callback_data === "regen"));

    const info = res();
    await botHandler({ method: "GET", headers: {} }, info);
    assert.equal(info.body.model, "openrouter/free");
  } finally {
    globalThis.fetch = realFetch;
  }
});
