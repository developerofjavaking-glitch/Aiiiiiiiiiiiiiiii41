// Tiny key-value store.
//  - Upstash Redis (REST) when UPSTASH_REDIS_REST_URL/TOKEN are set  -> durable
//  - In-memory Map otherwise (per warm serverless instance)           -> best effort
// If Redis is unreachable the store silently degrades to memory instead of crashing the bot.

const memory = (globalThis.__boomMemory ??= { kv: new Map(), sets: new Map() });

export function createStore(env, fetchImpl = fetch) {
  const remote = Boolean(env.redisUrl && env.redisToken);

  async function redis(args) {
    const res = await fetchImpl(env.redisUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.redisToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || `Redis HTTP ${res.status}`);
    return data.result;
  }

  async function run(remoteFn, localFn) {
    if (remote) {
      try {
        return await remoteFn();
      } catch (error) {
        console.error("[store] Redis failed, using memory fallback:", error.message);
      }
    }
    return localFn();
  }

  const alive = (entry) => entry && (!entry.exp || entry.exp > Date.now());
  const localGet = (key) => {
    const entry = memory.kv.get(key);
    if (alive(entry)) return entry.v;
    memory.kv.delete(key);
    return null;
  };
  const localSet = (key, v, ttl) => memory.kv.set(key, { v, exp: ttl ? Date.now() + ttl * 1000 : 0 });

  return {
    mode: remote ? "upstash-redis" : "memory",

    async getJSON(key) {
      const raw = await run(() => redis(["GET", key]), () => localGet(key));
      if (raw == null) return null;
      try {
        return typeof raw === "string" ? JSON.parse(raw) : raw;
      } catch {
        return null;
      }
    },

    async setJSON(key, value, ttlSeconds = 0) {
      const raw = JSON.stringify(value);
      await run(
        () => redis(ttlSeconds ? ["SET", key, raw, "EX", ttlSeconds] : ["SET", key, raw]),
        () => localSet(key, raw, ttlSeconds)
      );
    },

    async del(key) {
      await run(() => redis(["DEL", key]), () => memory.kv.delete(key));
    },

    // Atomic-ish counter. TTL is applied when the counter is created.
    async incr(key, ttlSeconds = 0) {
      return run(
        async () => {
          const n = await redis(["INCR", key]);
          if (n === 1 && ttlSeconds) await redis(["EXPIRE", key, ttlSeconds]);
          return Number(n);
        },
        () => {
          const current = Number(localGet(key) || 0) + 1;
          const existing = memory.kv.get(key);
          memory.kv.set(key, { v: String(current), exp: existing?.exp || (ttlSeconds ? Date.now() + ttlSeconds * 1000 : 0) });
          return current;
        }
      );
    },

    async getCount(key) {
      const raw = await run(() => redis(["GET", key]), () => localGet(key));
      return Number(raw || 0);
    },

    // true if the key was newly created (used for update de-duplication)
    async setNX(key, ttlSeconds) {
      return run(
        async () => (await redis(["SET", key, "1", "NX", "EX", ttlSeconds])) === "OK",
        () => {
          if (localGet(key) !== null) return false;
          localSet(key, "1", ttlSeconds);
          return true;
        }
      );
    },

    async sadd(setKey, member) {
      await run(
        () => redis(["SADD", setKey, String(member)]),
        () => {
          if (!memory.sets.has(setKey)) memory.sets.set(setKey, new Set());
          memory.sets.get(setKey).add(String(member));
        }
      );
    },

    async srem(setKey, member) {
      await run(
        () => redis(["SREM", setKey, String(member)]),
        () => memory.sets.get(setKey)?.delete(String(member))
      );
    },

    async scard(setKey) {
      return run(
        async () => Number(await redis(["SCARD", setKey])),
        () => memory.sets.get(setKey)?.size || 0
      );
    },

    async smembers(setKey) {
      return run(
        async () => (await redis(["SMEMBERS", setKey])) || [],
        () => [...(memory.sets.get(setKey) || [])]
      );
    },
  };
}

export function resetMemoryStore() {
  memory.kv.clear();
  memory.sets.clear();
}
