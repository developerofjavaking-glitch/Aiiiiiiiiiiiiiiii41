import { timingSafeEqual } from "node:crypto";

export const getHost = (req) => String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();

export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(String(b ?? ""));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function readBody(req) {
  const body = req.body;
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }
  return body ?? null;
}
