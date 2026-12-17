import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import botHandler from "./api/bot.js";
import healthHandler from "./api/health.js";
import setupHandler from "./api/setup.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");

// Load optional local .env file without overriding existing environment variables.
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(path.join(__dirname, ".env"));
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.warn("[server] Failed to load .env:", error.message);
    }
  }
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);
app.use(express.json({ limit: "1mb" }));

const wrap = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

// API routes and Vercel-equivalent rewrites (see vercel.json)
app.all("/webhook", wrap(botHandler));
app.all("/api/bot", wrap(botHandler));
app.all("/api/webhook", wrap(botHandler));
app.all("/setup", wrap(setupHandler));
app.all("/api/setup", wrap(setupHandler));
app.all("/health", wrap(healthHandler));
app.all("/api/health", wrap(healthHandler));

// Cache static assets for 24h (mirrors vercel.json headers)
app.use(
  "/assets",
  express.static(path.join(publicDir, "assets"), {
    setHeaders: (res) => {
      res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=86400");
    },
  })
);

// Serve static landing page and remaining public files
app.use(express.static(publicDir));

// Return JSON for malformed request bodies and unexpected errors
app.use((err, _req, res, _next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ ok: false, error: "Invalid JSON body" });
  }
  console.error("[server] Unhandled error:", err);
  return res.status(500).json({ ok: false, error: "Internal Server Error" });
});

app.listen(PORT, HOST, () => {
  console.log(`Boom AI listening on http://${HOST}:${PORT}`);
});
