import test from "node:test";
import assert from "node:assert/strict";
import { markdownToTelegramHtml, splitIntoChunks, stripThinking, escapeHtml } from "../lib/format.js";

test("escapes HTML special characters", () => {
  assert.equal(escapeHtml("a<b>&c"), "a&lt;b&gt;&amp;c");
});

test("converts bold, italic, code, links and headings", () => {
  const html = markdownToTelegramHtml("# Title\n**bold** and *it* and `x<1` [site](https://a.com?x=1&y=2)");
  assert.match(html, /<b>Title<\/b>/);
  assert.match(html, /<b>bold<\/b>/);
  assert.match(html, /<i>it<\/i>/);
  assert.match(html, /<code>x&lt;1<\/code>/);
  assert.match(html, /<a href="https:\/\/a\.com\?x=1&amp;y=2">site<\/a>/);
});

test("code blocks are escaped and not styled inside", () => {
  const html = markdownToTelegramHtml("```js\nconst a = **x** < 2;\n```");
  assert.equal(html, '<pre><code class="language-js">const a = **x** &lt; 2;</code></pre>');
});

test("bullets and snake_case are handled safely", () => {
  const html = markdownToTelegramHtml("* one\n- two\nuse my_var_name here");
  assert.match(html, /• one\n• two/);
  assert.match(html, /my_var_name/);
  assert.doesNotMatch(html, /<i>/);
});

test("javascript: links are not turned into anchors", () => {
  assert.doesNotMatch(markdownToTelegramHtml("[x](javascript:alert(1))"), /<a /);
});

test("short text is returned as one chunk", () => {
  assert.deepEqual(splitIntoChunks("hello", 100), ["hello"]);
});

test("long text is split under the limit on paragraph boundaries", () => {
  const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} ${"x".repeat(80)}`).join("\n\n");
  const chunks = splitIntoChunks(text, 500);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.length <= 500, `chunk too long: ${c.length}`);
  assert.equal(chunks.join("\n\n").replace(/\s+/g, ""), text.replace(/\s+/g, ""));
});

test("code fences stay balanced across chunks", () => {
  const code = Array.from({ length: 80 }, (_, i) => `line_${i} = ${i}`).join("\n");
  const chunks = splitIntoChunks("Intro\n```py\n" + code + "\n```\nOutro", 400);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.equal((c.match(/```/g) || []).length % 2, 0, "unbalanced fence");
  assert.ok(chunks[1].startsWith("```py"));
});

test("a single giant word is still split", () => {
  const chunks = splitIntoChunks("a".repeat(1000), 300);
  assert.ok(chunks.every((c) => c.length <= 300));
  assert.equal(chunks.join("").length, 1000);
});

test("stripThinking removes reasoning blocks", () => {
  assert.equal(stripThinking("<think>secret</think>Answer"), "Answer");
});

test("stripThinking handles unterminated and orphan reasoning tags", () => {
  assert.equal(stripThinking("<think>a</think>Hi"), "Hi");
  assert.equal(stripThinking("Hi <think>cut off"), "Hi");
  assert.equal(stripThinking("reasoning...</think>Answer"), "Answer");
});

test("stray NUL characters cannot corrupt code stashing", () => {
  assert.equal(markdownToTelegramHtml("a\u00000\u0000 `x`"), "a0 <code>x</code>");
});
