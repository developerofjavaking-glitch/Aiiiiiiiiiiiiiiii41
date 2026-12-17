// Text helpers: Markdown -> Telegram HTML, and fence-aware message chunking.

export function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Converts the Markdown LLMs usually produce into the small HTML subset Telegram supports.
 * Anything unsupported stays readable plain text. Telegram errors are still handled by a
 * plain-text fallback in telegram.js, so this only has to be "good", not perfect.
 */
export function markdownToTelegramHtml(markdown) {
  const stash = [];
  const keep = (html) => `\u0000${stash.push(html) - 1}\u0000`;

  let text = String(markdown).replace(/\r\n/g, "\n").replace(/\u0000/g, ""); // NULs are our stash markers

  // 1) fenced code blocks
  text = text.replace(/```([\w+#.-]*)[^\S\n]*\n?([\s\S]*?)```/g, (_, lang, code) => {
    const body = escapeHtml(code.replace(/\n$/, ""));
    return keep(lang ? `<pre><code class="language-${lang}">${body}</code></pre>` : `<pre>${body}</pre>`);
  });

  // 2) inline code
  text = text.replace(/`([^`\n]+)`/g, (_, code) => keep(`<code>${escapeHtml(code)}</code>`));

  // 3) escape everything else
  text = escapeHtml(text);

  // 4) block level
  text = text
    .replace(/^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm, "<b>$1</b>")
    .replace(/^[ \t]*[-*+][ \t]+/gm, "• ")
    .replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, "──────────")
    .replace(/^&gt;[ \t]?(.*)$/gm, "▎$1");

  // 5) inline styles
  text = text
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<b>$1</b>")
    .replace(/__(?=\S)([\s\S]*?\S)__/g, "<b>$1</b>")
    .replace(/(?<![\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, "<i>$1</i>")
    .replace(/(?<![\w_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w_])/g, "<i>$1</i>")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<s>$1</s>")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => `<a href="${url.replace(/"/g, "&quot;")}">${label}</a>`);

  // 6) restore stashed code
  return text.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[Number(i)]);
}

/**
 * Splits long text into <= maxLength pieces on paragraph > line > word boundaries.
 * If a split lands inside a ``` code fence, the fence is closed and re-opened so each
 * chunk stays valid.
 */
export function splitIntoChunks(text, maxLength = 3300) {
  const input = String(text ?? "");
  if (input.length <= maxLength) return [input];

  const limit = Math.max(200, maxLength - 12); // room for fence close/open
  const chunks = [];
  let remaining = input;
  let reopen = "";

  while ((reopen + remaining).length > maxLength) {
    const window = remaining.slice(0, limit - reopen.length);
    let at = window.lastIndexOf("\n\n");
    if (at < limit * 0.3) at = window.lastIndexOf("\n");
    if (at < limit * 0.3) at = window.lastIndexOf(" ");
    if (at < limit * 0.3) at = window.length;

    let part = reopen + remaining.slice(0, at).trimEnd();
    remaining = remaining.slice(at).replace(/^\s+/, "");

    const fences = part.match(/```/g)?.length || 0;
    if (fences % 2 === 1) {
      const lang = lastOpenFenceLang(part);
      part += "\n```";
      reopen = "```" + lang + "\n";
    } else {
      reopen = "";
    }
    if (part.trim()) chunks.push(part);
  }

  const tail = (reopen + remaining).trim();
  if (tail) chunks.push(tail);
  return chunks;
}

function lastOpenFenceLang(part) {
  const matches = [...part.matchAll(/```([\w+#.-]*)/g)];
  return matches.length ? matches[matches.length - 1][1] || "" : "";
}

export function stripThinking(text) {
  return String(text ?? "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, "")
    .replace(/<think(?:ing)?>[\s\S]*$/i, "") // unterminated block (answer was cut off while "thinking")
    .replace(/^[\s\S]*?<\/think(?:ing)?>/i, "") // closing tag without an opening one
    .trim();
}

export function truncate(text, max) {
  const s = String(text ?? "");
  return s.length <= max ? s : s.slice(0, max - 1) + "…";
}
