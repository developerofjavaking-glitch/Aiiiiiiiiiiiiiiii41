import test from "node:test";
import assert from "node:assert/strict";
import { createStore, resetMemoryStore } from "../lib/store.js";

const env = { redisUrl: "", redisToken: "" };

test("memory store: json, counters, setNX, sets", async () => {
  resetMemoryStore();
  const s = createStore(env);
  assert.equal(s.mode, "memory");
  await s.setJSON("a", { x: 1 });
  assert.deepEqual(await s.getJSON("a"), { x: 1 });
  assert.equal(await s.incr("c"), 1);
  assert.equal(await s.incr("c"), 2);
  assert.equal(await s.setNX("n", 10), true);
  assert.equal(await s.setNX("n", 10), false);
  await s.sadd("set", 5);
  await s.sadd("set", 5);
  assert.equal(await s.scard("set"), 1);
  await s.srem("set", 5);
  assert.equal(await s.scard("set"), 0);
  await s.del("a");
  assert.equal(await s.getJSON("a"), null);
});

test("redis store sends REST commands and falls back to memory on failure", async () => {
  resetMemoryStore();
  const calls = [];
  const ok = async (url, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ result: "OK" }) };
  };
  const s = createStore({ redisUrl: "https://r.example", redisToken: "t" }, ok);
  assert.equal(s.mode, "upstash-redis");
  await s.setJSON("k", { a: 1 }, 30);
  assert.deepEqual(calls[0], ["SET", "k", '{"a":1}', "EX", 30]);

  const broken = async () => {
    throw new Error("network down");
  };
  const f = createStore({ redisUrl: "https://r.example", redisToken: "t" }, broken);
  await f.setJSON("k2", { b: 2 });
  assert.deepEqual(await f.getJSON("k2"), { b: 2 });
});
