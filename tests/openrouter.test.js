import test from "node:test";
import assert from "node:assert/strict";
import { complete, AIError, friendlyAIError } from "../lib/openrouter.js";

const reply = (status, body, headers = {}) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => JSON.stringify(body),
});
const good = (text) => reply(200, { model: "x/actual", choices: [{ message: { content: text } }] });
const sequence = (...steps) => {
  let n = 0;
  const fn = async (...args) => steps[Math.min(n++, steps.length - 1)](...args);
  fn.calls = () => n;
  return fn;
};
const base = { apiKey: "k", model: "openrouter/free", messages: [], backoffMs: 1 };

test("returns the answer and the model that really answered", async () => {
  const r = await complete({ ...base, fetchImpl: good("hi") });
  assert.equal(r.text, "hi");
  assert.equal(r.requested, "openrouter/free");
  assert.equal(r.model, "x/actual");
  assert.equal(r.attempts, 1);
});

test("sends exactly the single configured model", async () => {
  let sent;
  await complete({ ...base, fetchImpl: async (url, init) => ((sent = JSON.parse(init.body)), good("ok")()) });
  assert.equal(sent.model, "openrouter/free");
});

test("retries the same model after a 429", async () => {
  const fetchImpl = sequence(reply(429, {}), good("second"));
  const r = await complete({ ...base, fetchImpl });
  assert.equal(r.text, "second");
  assert.equal(r.attempts, 2);
});

test("retries on 5xx, empty content and HTTP-200 error bodies", async () => {
  const fetchImpl = sequence(reply(503, {}), good(""), reply(200, { error: { code: 429, message: "busy" } }), good("finally"));
  const r = await complete({ ...base, maxAttempts: 4, fetchImpl });
  assert.equal(r.text, "finally");
  assert.equal(r.attempts, 4);
});

test("gives up after maxAttempts", async () => {
  const fetchImpl = sequence(reply(503, {}));
  await assert.rejects(complete({ ...base, fetchImpl }), (e) => e.kind === "unavailable");
  assert.equal(fetchImpl.calls(), 3);
});

test("auth, credits, quota and bad requests are not retried", async () => {
  for (const [status, body, kind] of [
    [401, {}, "auth"],
    [402, {}, "credits"],
    [429, { error: { message: "Rate limit exceeded: free-models-per-day" } }, "quota"],
    [400, {}, "bad_request"],
  ]) {
    const fetchImpl = sequence(reply(status, body));
    await assert.rejects(complete({ ...base, fetchImpl }), (e) => e instanceof AIError && e.kind === kind, `${status} -> ${kind}`);
    assert.equal(fetchImpl.calls(), 1);
  }
});

test("reasoning blocks are removed, even unterminated ones", async () => {
  assert.equal((await complete({ ...base, fetchImpl: good("<think>hmm</think>Answer") })).text, "Answer");
  const cut = sequence(good("<think>never finished"), good("Recovered"));
  assert.equal((await complete({ ...base, fetchImpl: cut })).text, "Recovered");
});

test("array content parts are joined", async () => {
  const fetchImpl = reply(200, { choices: [{ message: { content: [{ text: "a" }, { text: "b" }] } }] });
  assert.equal((await complete({ ...base, fetchImpl })).text, "ab");
});

test("timeouts are reported", async () => {
  const slow = (url, { signal }) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(Object.assign(new Error("x"), { name: "AbortError" }))));
  await assert.rejects(complete({ ...base, fetchImpl: slow, attemptTimeoutMs: 30, budgetMs: 5000, maxAttempts: 1 }), (e) => e.kind === "timeout");
});

test("network errors are retried then reported as unavailable", async () => {
  const fetchImpl = sequence(async () => {
    throw new TypeError("fetch failed");
  });
  await assert.rejects(complete({ ...base, fetchImpl }), (e) => e.kind === "unavailable");
  assert.equal(fetchImpl.calls(), 3);
});

test("every error kind has a friendly message", () => {
  for (const kind of ["auth", "credits", "quota", "bad_request", "timeout", "empty", "unavailable", undefined]) {
    assert.ok(friendlyAIError({ kind }).length > 10);
  }
});
