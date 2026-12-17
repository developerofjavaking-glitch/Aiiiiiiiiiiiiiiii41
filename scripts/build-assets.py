#!/usr/bin/env python3
"""Generates every SVG/PNG asset used by the README, landing page and Telegram /start banner.
Usage: pip install cairosvg && python3 scripts/build-assets.py"""
import os
from xml.sax.saxutils import escape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
PUB = os.path.join(ROOT, "public", "assets")
os.makedirs(DOCS, exist_ok=True)
os.makedirs(PUB, exist_ok=True)

FONT = "Poppins, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
BG, CARD, LINE, TXT, MUTED = "#0A0A0A", "#141416", "#2A2A30", "#FFFFFF", "#9A9AA5"
A1, A2 = "#8B5CF6", "#22D3EE"

DEFS = f"""<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{A1}"/><stop offset="1" stop-color="{A2}"/></linearGradient>
<radialGradient id="glow" cx="50%" cy="0%" r="75%"><stop offset="0" stop-color="{A1}" stop-opacity=".35"/><stop offset="1" stop-color="{A1}" stop-opacity="0"/></radialGradient>
<pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#ffffff" fill-opacity=".07"/></pattern>
<marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{A2}"/></marker>
</defs>"""


def svg(w, h, body, title=""):
    t = f"<title>{escape(title)}</title>" if title else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" '
            f'font-family="{FONT}">{t}{DEFS}<rect width="{w}" height="{h}" fill="{BG}"/>{body}</svg>\n')


def t(x, y, s, size=16, w=400, fill=TXT, anchor="start", ls=0, op=1):
    return (f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{w}" fill="{fill}" text-anchor="{anchor}" '
            f'letter-spacing="{ls}" fill-opacity="{op}">{escape(s)}</text>')


def box(x, y, w, h, r=16, fill=CARD, stroke=LINE, sw=1.5):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'


def arrow(x1, y1, x2, y2, label="", lx=None, ly=None, dash=False):
    d = ' stroke-dasharray="6 6"' if dash else ""
    out = f'<path d="M{x1} {y1} L{x2} {y2}" stroke="{A2}" stroke-width="2" fill="none" marker-end="url(#arr)"{d}/>'
    if label:
        out += t(lx if lx is not None else (x1 + x2) / 2, ly if ly is not None else (y1 + y2) / 2 - 10, label, 12, 500, MUTED, "middle")
    return out


def mark(x, y, s):
    """Brand mark: gradient rounded square with a 'boom' burst."""
    c = s / 2
    pts = []
    import math
    for i in range(16):
        r = s * (0.34 if i % 2 == 0 else 0.15)
        a = math.pi * i / 8 - math.pi / 2
        pts.append(f"{x + c + r * math.cos(a):.1f},{y + c + r * math.sin(a):.1f}")
    return (f'<rect x="{x}" y="{y}" width="{s}" height="{s}" rx="{s * .24}" fill="url(#g)"/>'
            f'<polygon points="{" ".join(pts)}" fill="#0A0A0A"/>')


def write(name, content, also_public=False):
    for folder in ([DOCS, PUB] if also_public else [DOCS]):
        with open(os.path.join(folder, name), "w", encoding="utf-8") as f:
            f.write(content)


# ───────────────────────── hero banner ─────────────────────────
def banner(w, h, sub, chips):
    cx = w / 2
    s = h / 640
    body = (f'<rect width="{w}" height="{h}" fill="url(#dots)"/><rect width="{w}" height="{h}" fill="url(#glow)"/>'
            + mark(cx - 36 * s, h * .13, 72 * s)
            + t(cx, h * .52, "BOOM AI", 128 * s, 700, TXT, "middle", 4 * s)
            + t(cx, h * .52 + 52 * s, "next layer AI for properties", 30 * s, 300, TXT, "middle", 3 * s, .85)
            + t(cx, h * .52 + 96 * s, sub, 20 * s, 400, MUTED, "middle"))
    cw = 150 * s
    gap = 16 * s
    total = len(chips) * cw + (len(chips) - 1) * gap
    x = cx - total / 2
    y = h * .84
    for c in chips:
        body += (f'<rect x="{x:.1f}" y="{y:.1f}" width="{cw:.1f}" height="{40 * s:.1f}" rx="{20 * s:.1f}" fill="#ffffff" fill-opacity=".05" stroke="{LINE}"/>'
                 + t(x + cw / 2, y + 26 * s, c, 15 * s, 500, TXT, "middle"))
        x += cw + gap
    return svg(w, h, body, "Boom AI banner")


CHIPS = ["Telegram", "OpenRouter", "Vercel", "Serverless"]
write("banner.svg", banner(1280, 480, "A fast AI assistant with memory, personas & multi-language replies", CHIPS), True)
write("welcome.svg", banner(1280, 640, "Your AI assistant on Telegram", CHIPS))
write("og.svg", banner(1200, 630, "Serverless Telegram AI bot · OpenRouter · Vercel", CHIPS))
write("logo.svg", svg(512, 512, mark(40, 40, 432), "Boom AI logo").replace(f'<rect width="512" height="512" fill="{BG}"/>', ""), True)
write("favicon.svg", svg(64, 64, mark(2, 2, 60), "Boom AI").replace(f'<rect width="64" height="64" fill="{BG}"/>', ""), True)

# ───────────────────────── architecture ─────────────────────────
a = ""
a += t(600, 48, "Architecture", 28, 700, TXT, "middle")
a += t(600, 76, "Webhook-driven, serverless, no servers to babysit", 15, 400, MUTED, "middle")
# user
a += box(40, 210, 180, 110) + t(130, 255, "You", 20, 600, TXT, "middle") + t(130, 282, "Telegram app", 14, 400, MUTED, "middle") + t(130, 302, "private chat or group", 12, 400, MUTED, "middle")
# telegram
a += box(290, 210, 190, 110) + t(385, 255, "Telegram Cloud", 20, 600, TXT, "middle") + t(385, 282, "Bot API", 14, 400, MUTED, "middle") + t(385, 302, "queues & retries updates", 12, 400, MUTED, "middle")
# vercel
a += box(560, 120, 320, 300, 20, "#101014", A1, 2)
a += t(720, 156, "Vercel Serverless Function", 17, 700, TXT, "middle")
inner = [("POST /webhook  >  api/bot.js", "verifies secret header"), ("lib/handler.js", "dedupe · access · rate limit"), ("commands · chat · callbacks", "personas · language · memory"), ("lib/openrouter.js", "model fallback chain")]
for i, (h1, h2) in enumerate(inner):
    y = 178 + i * 58
    a += box(580, y, 280, 48, 10, CARD, LINE, 1) + t(594, y + 21, h1, 13, 600, TXT) + t(594, y + 38, h2, 11.5, 400, MUTED)
# openrouter
a += box(960, 120, 210, 130) + t(1065, 160, "OpenRouter", 19, 600, TXT, "middle") + t(1065, 186, "openrouter/free", 12.5, 400, MUTED, "middle") + t(1065, 206, "then llama-3.3-70b:free", 12.5, 400, MUTED, "middle") + t(1065, 226, "then gemini-flash:free", 12.5, 400, MUTED, "middle")
# redis
a += box(960, 290, 210, 130) + t(1065, 330, "Upstash Redis", 19, 600, TXT, "middle") + t(1065, 356, "chat memory · settings", 12.5, 400, MUTED, "middle") + t(1065, 376, "rate limits · dedupe", 12.5, 400, MUTED, "middle") + t(1065, 396, "(optional, free tier)", 12.5, 400, MUTED, "middle")
# arrows
a += arrow(220, 245, 288, 245, "message", 254, 232)
a += arrow(480, 245, 558, 245, "HTTPS POST", 519, 232)
a += arrow(882, 185, 958, 185, "prompt", 920, 172)
a += arrow(958, 220, 882, 220, "answer", 920, 243)
a += arrow(882, 340, 958, 340, "REST", 920, 327)
a += arrow(958, 372, 882, 372, "state", 920, 395)
a += f'<path d="M720 422 L720 470 L385 470 L385 322" stroke="{A1}" stroke-width="2" fill="none" stroke-dasharray="6 6" marker-end="url(#arr)"/>'
a += t(552, 490, "sendMessage / editMessageText (HTML formatted, chunked)", 12.5, 500, MUTED, "middle")
a += f'<path d="M290 290 L220 290" stroke="{A1}" stroke-width="2" fill="none" stroke-dasharray="6 6" marker-end="url(#arr)"/>'
write("architecture.svg", svg(1200, 520, a, "Boom AI architecture"))

# ───────────────────────── request pipeline ─────────────────────────
steps = [("Verify secret", "secret-token header must match"), ("De-duplicate", "update_id seen before? skip it"), ("Access control", "ALLOWED_USER_IDS · groups need @mention"),
         ("Rate limit", "N messages / minute per user"), ("Route", "command · button press · chat message"), ("Build prompt", "persona + language + memory + date"),
         ("Ask OpenRouter", "falls back through your MODELS list"), ("Format", "Markdown to Telegram HTML, split in chunks"), ("Reply & remember", "send message, save history, count stats")]
f = t(600, 46, "What happens to every message", 28, 700, TXT, "middle") + t(600, 74, "Nine steps, all inside one serverless invocation (< 60 s)", 15, 400, MUTED, "middle")
for i, (h1, h2) in enumerate(steps):
    r, k = divmod(i, 3)
    c = k if r % 2 == 0 else 2 - k          # snake layout: row 2 runs right to left
    x, y = 60 + c * 370, 110 + r * 150
    f += box(x, y, 340, 118) + f'<circle cx="{x + 36}" cy="{y + 36}" r="20" fill="url(#g)"/>' + t(x + 36, y + 43, str(i + 1), 18, 700, "#0A0A0A", "middle")
    f += t(x + 70, y + 42, h1, 19, 600) + t(x + 24, y + 82, h2, 13, 400, MUTED)
    if k < 2:
        if r % 2 == 0:
            f += arrow(x + 342, y + 59, x + 366, y + 59)
        else:
            f += arrow(x - 2, y + 59, x - 26, y + 59)
    elif r < 2:
        f += f'<path d="M{x + 170} {y + 120} L{x + 170} {y + 146}" stroke="{A2}" stroke-width="2" marker-end="url(#arr)"/>'
write("flow.svg", svg(1200, 580, f, "Message pipeline"))

# ───────────────────────── features grid ─────────────────────────
def icon(kind, x, y):
    s = f'stroke="url(#g)" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"'
    P = {
        "mem": f'<ellipse cx="{x+14}" cy="{y+7}" rx="11" ry="5" {s}/><path d="M{x+3} {y+7}v14c0 3 5 5 11 5s11-2 11-5V{y+7}M{x+3} {y+14}c0 3 5 5 11 5s11-2 11-5" {s}/>',
        "mask": f'<circle cx="{x+14}" cy="{y+14}" r="11" {s}/><path d="M{x+9} {y+11}h.1M{x+19} {y+11}h.1M{x+9} {y+18}c2 3 8 3 10 0" {s}/>',
        "globe": f'<circle cx="{x+14}" cy="{y+14}" r="11" {s}/><ellipse cx="{x+14}" cy="{y+14}" rx="5" ry="11" {s}/><path d="M{x+3} {y+14}h22" {s}/>',
        "layers": f'<path d="M{x+14} {y+3}l11 6-11 6-11-6z M{x+3} {y+15}l11 6 11-6 M{x+3} {y+21}l11 6 11-6" {s}/>',
        "shield": f'<path d="M{x+14} {y+3}l10 4v8c0 7-4 11-10 13-6-2-10-6-10-13V{y+7}z" {s}/><path d="M{x+10} {y+14}l3 3 5-6" {s}/>',
        "bolt": f'<path d="M{x+16} {y+2}L{x+5} {y+16}h8l-2 10 11-14h-8z" {s}/>',
        "sliders": f'<path d="M{x+4} {y+8}h20M{x+4} {y+14}h20M{x+4} {y+20}h20" {s}/><circle cx="{x+10}" cy="{y+8}" r="2.5" {s}/><circle cx="{x+19}" cy="{y+14}" r="2.5" {s}/><circle cx="{x+12}" cy="{y+20}" r="2.5" {s}/>',
        "users": f'<circle cx="{x+10}" cy="{y+10}" r="4.5" {s}/><circle cx="{x+20}" cy="{y+12}" r="3.5" {s}/><path d="M{x+2} {y+25}c0-5 4-8 8-8s8 3 8 8M{x+18} {y+19}c4 0 8 2 8 6" {s}/>',
        "refresh": f'<path d="M{x+24} {y+10}A10 10 0 1 0 {x+25} {y+17}" {s}/><path d="M{x+25} {y+3}v8h-8" {s}/>',
    }
    return P[kind]

feats = [("mem", "Conversation memory", "Remembers the last messages per chat (Upstash Redis, 7-day TTL)."), ("mask", "7 personas", "Coder, Teacher, Writer, Analyst, Concise, Friendly or Balanced."),
         ("globe", "Any language", "Bangla, Hindi, Arabic, Spanish… or Auto-match the user."), ("layers", "Smart retries", "If the free model is busy, the bot retries automatically."),
         ("sliders", "Settings panel", "Inline buttons for persona, language, model & memory."), ("refresh", "Regenerate", "One tap to get another answer, no retyping."),
         ("users", "Group ready", "Answers only to @mentions and replies; tags speakers."), ("shield", "Secure by default", "Webhook secret, rate limits, allow-list, admin tools."),
         ("bolt", "Fast & cheap", "Zero dependencies, serverless, runs on free tiers.")]
g = t(600, 46, "Features", 28, 700, TXT, "middle") + t(600, 74, "Everything you need for a production Telegram AI bot", 15, 400, MUTED, "middle")
for i, (ic, h1, h2) in enumerate(feats):
    r, c = divmod(i, 3)
    x, y = 60 + c * 370, 108 + r * 150
    g += box(x, y, 340, 126) + icon(ic, x + 24, y + 24) + t(x + 70, y + 46, h1, 18, 600)
    words, line, lines = h2.split(), "", []
    for wd in words:
        if len(line + " " + wd) > 42:
            lines.append(line); line = wd
        else:
            line = (line + " " + wd).strip()
    lines.append(line)
    for j, ln in enumerate(lines[:2]):
        g += t(x + 24, y + 82 + j * 20, ln, 13, 400, MUTED)
write("features.svg", svg(1200, 580, g, "Boom AI features"))

# ───────────────────────── setup steps ─────────────────────────
st = [("1", "Create the bot", "Telegram: @BotFather", "/newbot, copy BOT_TOKEN"), ("2", "Get an AI key", "openrouter.ai/keys", "copy OPENROUTER_API_KEY"),
      ("3", "Deploy on Vercel", "Import the repo", "add environment variables"), ("4", "Install webhook", "open /setup?secret=…", "in your browser, done"), ("5", "Say hello", "Telegram: /start", "your bot is live")]
s = t(600, 46, "Go live in 5 steps", 28, 700, TXT, "middle") + t(600, 74, "About 5 minutes, no server to manage, free tiers are enough", 15, 400, MUTED, "middle")
for i, (n, h1, h2, h3) in enumerate(st):
    x = 36 + i * 232
    s += box(x, 110, 212, 200) + f'<circle cx="{x + 106}" cy="150" r="24" fill="url(#g)"/>' + t(x + 106, 158, n, 22, 700, "#0A0A0A", "middle")
    s += t(x + 106, 208, h1, 17, 600, TXT, "middle") + t(x + 106, 244, h2, 13, 500, A2, "middle") + t(x + 106, 270, h3, 12.5, 400, MUTED, "middle")
    if i < 4:
        s += arrow(x + 214, 210, x + 230, 210)
write("setup-steps.svg", svg(1200, 340, s, "Setup steps"))

# ───────────────────────── chat preview ─────────────────────────
def bubble(x, y, w, lines, mine=False, size=15):
    h = 22 + len(lines) * 22
    fill = "url(#g)" if mine else "#1E1E24"
    col = "#0A0A0A" if mine else TXT
    out = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="18" fill="{fill}"/>'
    for i, ln in enumerate(lines):
        out += t(x + 16, y + 28 + i * 22, ln, size, 500 if mine else 400, col)
    return out, h

c = f'<rect x="0" y="0" width="760" height="70" fill="#111114"/>' + mark(20, 15, 40) + t(74, 36, "Boom AI", 18, 600) + t(74, 56, "bot · online", 12.5, 400, A2)
y = 96
b, h = bubble(440, y, 300, ["Explain webhooks like I'm 12"], True); c += b; y += h + 14
b, h = bubble(20, y, 600, ["Imagine you ordered a pizza. Polling is you calling every", "minute: “Is it ready yet?”. A webhook is the pizzeria", "calling YOU the moment it's ready.", "", "• You give them your phone number (the URL)", "• They call only when something happens", "• No wasted calls, instant news"]); c += b; y += h + 8
c += box(20, y, 150, 38, 19, "#1E1E24", LINE) + t(95, y + 25, "🔄 Regenerate" if False else "Regenerate", 14, 500, A2, "middle") + box(182, y, 130, 38, 19, "#1E1E24", LINE) + t(247, y + 25, "New chat", 14, 500, A2, "middle"); y += 62
b, h = bubble(440, y, 300, ["/persona coder"], True); c += b; y += h + 14
b, h = bubble(20, y, 420, ["Persona set to Coder."]); c += b; y += h + 14
b, h = bubble(440, y, 300, ["Show a webhook in Node.js"], True); c += b; y += h + 14
code = ["export default (req, res) => {", "  console.log(req.body);", "  res.status(200).end();", "};"]
h = 50 + len(code) * 22
c += f'<rect x="20" y="{y}" width="480" height="{h}" rx="18" fill="#1E1E24"/><rect x="34" y="{y + 14}" width="452" height="{h - 28}" rx="10" fill="#0A0A0A"/>'
for i, ln in enumerate(code):
    c += f'<text x="48" y="{y + 38 + i * 22}" font-size="14" fill="#C9D1D9" font-family="\'DejaVu Sans Mono\', Menlo, Consolas, monospace" xml:space="preserve">{escape(ln)}</text>'
y += h + 20
c += box(16, y, 728, 50, 25, "#1E1E24", LINE) + t(40, y + 31, "Message", 15, 400, MUTED)
H = int(y + 76)
write("chat-preview.svg", svg(760, H, c, "Example conversation"))

print("SVGs written")

# ───────────────────────── PNG exports ─────────────────────────
try:
    import cairosvg
    def png(src, dst, w=None):
        cairosvg.svg2png(url=src, write_to=dst, output_width=w)
    png(os.path.join(DOCS, "welcome.svg"), os.path.join(PUB, "welcome.png"))
    png(os.path.join(DOCS, "og.svg"), os.path.join(PUB, "og.png"))
    png(os.path.join(PUB, "logo.svg"), os.path.join(PUB, "logo-512.png"), 512)
    png(os.path.join(PUB, "favicon.svg"), os.path.join(PUB, "favicon.png"), 128)
    png(os.path.join(DOCS, "chat-preview.svg"), os.path.join(DOCS, "chat-preview.png"), 760)
    print("PNGs written")
except ImportError:
    print("cairosvg not installed - skipped PNG export (pip install cairosvg)")
