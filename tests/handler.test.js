import test from "node:test";
import assert from "node:assert/strict";
import { loadEnv } from "../lib/config.js";
import { createStore, resetMemoryStore } from "../lib/store.js";
import { handleUpdate } from "../lib/handler.js";

function setup(extraEnv = {}) {
  resetMemoryStore();
  const env = loadEnv({ BOT_TOKEN: "111:abc", OPENROUTER_API_KEY: "k", BOT_USERNAME: "boom_bot", ...extraEnv });
  const sent = [];
  const tg = {
    sendMessage: async (chatId, text, o = {}) => (sent.push({ type: "msg", chatId, text, ...o }), { message_id: sent.length }),
    sendLong: async (chatId, text, o = {}) => (sent.push({ type: "long", chatId, text, ...o }), { message_id: sent.length }),
    sendPhoto: async (chatId, photo, caption) => (sent.push({ type: "photo", chatId, photo, caption }), { message_id: 1 }),
    editMessage: async (chatId, id, text) => sent.push({ type: "edit", chatId, text }),
    sendChatAction: async () => null,
    answerCallback: async (id, text) => sent.push({ type: "toast", text }),
    getMe: async () => ({ id: 111, username: "boom_bot" }),
  };
  const aiCalls = [];
  const ai = async (args) => (aiCalls.push(args), { text: `answer ${aiCalls.length}`, model: "m" });
  let uid = 0;
  const deps = { env, store: createStore(env), tg, ai, host: "bot.vercel.app" };
  const send = (text, extra = {}) =>
    handleUpdate(
      { update_id: ++uid, message: { message_id: uid, text, chat: { id: 42, type: "private" }, from: { id: 7, first_name: "Rafi" }, ...extra } },
      deps
    );
  const press = (data) =>
    handleUpdate({ update_id: ++uid, callback_query: { id: "cb" + uid, data, from: { id: 7, first_name: "Rafi" }, message: { message_id: 5, chat: { id: 42, type: "private" } } } }, deps);
  return { env, sent, aiCalls, send, press, deps };
}

test("/start sends the banner photo from the deployment domain", async () => {
  const { send, sent } = setup();
  await send("/start");
  assert.equal(sent[0].type, "photo");
  assert.equal(sent[0].photo, "https://bot.vercel.app/assets/welcome.png");
  assert.match(sent[0].caption, /Welcome Rafi/);
});

test("chat keeps memory between messages and sends the history to the model", async () => {
  const { send, aiCalls } = setup();
  await send("My name is Rafi");
  await send("What is my name?");
  const roles = aiCalls[1].messages.map((m) => m.role);
  assert.deepEqual(roles, ["system", "user", "assistant", "user"]);
  assert.match(aiCalls[1].messages[1].content, /My name is Rafi/);
});

test("/new clears memory", async () => {
  const { send, aiCalls } = setup();
  await send("hello");
  await send("/new");
  await send("again");
  assert.equal(aiCalls[1].messages.length, 2); // system + user only
});

test("persona and language are applied to the system prompt", async () => {
  const { send, aiCalls } = setup();
  await send("/persona coder");
  await send("/lang Bangla");
  await send("hi");
  const system = aiCalls[0].messages[0].content;
  assert.match(system, /senior software engineer/);
  assert.match(system, /Reply in Bangla/);
});

test("settings buttons update and redraw the panel", async () => {
  const { send, press, sent, aiCalls } = setup();
  await press("p:teacher");
  assert.equal(sent.at(-1).type, "edit");
  assert.match(sent.at(-1).text, /Teacher/);
  await press("mem");
  await send("a");
  await send("b");
  assert.equal(aiCalls[1].messages.length, 2); // memory off -> no history
});

test("regenerate re-asks the last question without duplicating history", async () => {
  const { send, press, aiCalls } = setup();
  await send("Explain DNS");
  await press("regen");
  assert.equal(aiCalls.length, 2);
  assert.match(aiCalls[1].messages.at(-1).content, /Explain DNS/);
  await send("next");
  assert.equal(aiCalls[2].messages.filter((m) => m.role === "user").length, 2);
});

test("duplicate updates are processed once", async () => {
  const { deps, aiCalls } = setup();
  const update = { update_id: 99, message: { message_id: 1, text: "hi", chat: { id: 1, type: "private" }, from: { id: 1, first_name: "A" } } };
  await handleUpdate(update, deps);
  await handleUpdate(update, deps);
  assert.equal(aiCalls.length, 1);
});

test("rate limiting blocks after the limit and warns once", async () => {
  const { send, sent, aiCalls } = setup({ RATE_LIMIT_PER_MINUTE: "2" });
  for (let i = 0; i < 5; i++) await send(`m${i}`);
  assert.equal(aiCalls.length, 2);
  assert.equal(sent.filter((s) => /Slow down/.test(s.text || "")).length, 1);
});

test("groups ignore chatter but answer mentions and replies", async () => {
  const { deps, aiCalls } = setup();
  const group = (text, extra = {}, id = Math.random()) =>
    handleUpdate({ update_id: id, message: { message_id: 3, text, chat: { id: -5, type: "supergroup" }, from: { id: 8, first_name: "Sam" }, ...extra } }, deps);
  await group("just people talking", {}, 1);
  await group("@boom_bot what is 2+2?", {}, 2);
  await group("thanks", { reply_to_message: { from: { id: 111 }, text: "answer" } }, 3);
  await group("/help@other_bot", {}, 4);
  assert.equal(aiCalls.length, 2);
  assert.match(aiCalls[0].messages.at(-1).content, /^\[Sam\]: what is 2\+2\?/);
});

test("private bot mode blocks unknown users", async () => {
  const { send, sent, aiCalls } = setup({ ALLOWED_USER_IDS: "999" });
  await send("hi");
  assert.equal(aiCalls.length, 0);
  assert.match(sent[0].text, /private/);
});

test("admin commands are hidden from normal users and work for admins", async () => {
  const user = setup();
  await user.send("/stats");
  assert.equal(user.aiCalls.length, 1); // treated as normal text, not a stats call

  const admin = setup({ ADMIN_IDS: "7" });
  await admin.send("/stats");
  assert.match(admin.sent[0].text, /stats/);
  assert.equal(admin.aiCalls.length, 0);
});

test("/translate uses a one-shot call and supports replies", async () => {
  const { send, aiCalls } = setup();
  await send("/translate Bangla Good morning");
  await send("/translate French", { reply_to_message: { text: "How are you?", from: { id: 3 } } });
  assert.match(aiCalls[0].messages[0].content, /into Bangla/);
  assert.equal(aiCalls[0].messages[1].content, "Good morning");
  assert.equal(aiCalls[1].messages[1].content, "How are you?");
});

test("AI failures produce a friendly message", async () => {
  const { deps, sent } = setup();
  deps.ai = async () => {
    throw Object.assign(new Error("x"), { kind: "unavailable" });
  };
  await handleUpdate({ update_id: 1, message: { message_id: 1, text: "hi", chat: { id: 1, type: "private" }, from: { id: 1, first_name: "A" } } }, deps);
  assert.match(sent.at(-1).text, /busy/);
});

test("/forget deletes stored data", async () => {
  const { send, aiCalls } = setup();
  await send("/persona coder");
  await send("hello");
  await send("/forget");
  await send("again");
  assert.equal(aiCalls[1].messages.length, 2);
  assert.doesNotMatch(aiCalls[1].messages[0].content, /software engineer/);
});

test("the bot always asks the single openrouter/free model", async () => {
  const { send, aiCalls, env } = setup({ MODELS: "a,b,c" }); // legacy MODELS is ignored
  await send("hello");
  assert.equal(env.model, "openrouter/free");
  assert.equal(aiCalls[0].model, "openrouter/free");
  assert.equal(aiCalls[0].models, undefined);
});

test("regenerate keeps the previous answer in memory when the AI fails", async () => {
  const { send, press, deps, aiCalls } = setup();
  await send("Explain DNS");
  const ok = deps.ai;
  deps.ai = async () => {
    throw Object.assign(new Error("x"), { kind: "unavailable" });
  };
  await press("regen");
  deps.ai = ok;
  await send("and then?");
  const roles = aiCalls.at(-1).messages.map((m) => m.role);
  assert.deepEqual(roles, ["system", "user", "assistant", "user"]);
});

test("unknown slash commands are ignored in groups but answered in private chats", async () => {
  const { deps, send, aiCalls } = setup();
  await handleUpdate({ update_id: 500, message: { message_id: 1, text: "/whatever", chat: { id: -9, type: "group" }, from: { id: 8, first_name: "Sam" } } }, deps);
  assert.equal(aiCalls.length, 0);
  await send("/whatever");
  assert.equal(aiCalls.length, 1);
});

test("/lang keeps combining marks of non-Latin scripts", async () => {
  const { send, aiCalls } = setup();
  await send("/lang বাংলা");
  await send("hi");
  assert.match(aiCalls[0].messages[0].content, /Reply in বাংলা/);
});

test("/model only reports the single model", async () => {
  const { send, sent, aiCalls } = setup();
  await send("/model");
  assert.equal(aiCalls.length, 0);
  assert.match(sent[0].text, /openrouter\/free/);
});

test("memory is stored in whole user+assistant pairs", async () => {
  const { send, aiCalls } = setup({ MEMORY_MESSAGES: "5" }); // rounded down to 4
  for (const m of ["one", "two", "three", "four"]) await send(m);
  const roles = aiCalls.at(-1).messages.map((m) => m.role);
  assert.deepEqual(roles, ["system", "user", "assistant", "user", "assistant", "user"]);
});
