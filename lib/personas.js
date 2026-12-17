// Personas (answer styles) and languages users can pick from /settings.

export const PERSONAS = Object.freeze({
  default: {
    id: "default",
    emoji: "🤖",
    label: "Balanced",
    prompt: "Be a balanced, friendly general-purpose assistant.",
  },
  coder: {
    id: "coder",
    emoji: "👨‍💻",
    label: "Coder",
    prompt:
      "Act as a senior software engineer. Give working, minimal code in fenced code blocks with the language tag, explain the key idea briefly, mention edge cases and security concerns, and prefer modern best practices.",
  },
  teacher: {
    id: "teacher",
    emoji: "🎓",
    label: "Teacher",
    prompt:
      "Act as a patient teacher. Explain step by step with simple words and a concrete example, then finish with a one-line recap or a quick check question.",
  },
  writer: {
    id: "writer",
    emoji: "✍️",
    label: "Writer",
    prompt:
      "Act as a professional writer and editor. Produce polished, natural text, match the requested tone, and offer one short alternative when it helps.",
  },
  analyst: {
    id: "analyst",
    emoji: "📊",
    label: "Analyst",
    prompt:
      "Act as a clear-thinking analyst. Structure answers as: Summary, Key points, Risks/Trade-offs, Recommendation. Be quantitative when possible and flag weak assumptions.",
  },
  concise: {
    id: "concise",
    emoji: "⚡",
    label: "Concise",
    prompt: "Answer in as few words as possible: at most 3 short sentences or 5 bullets. No preamble.",
  },
  friend: {
    id: "friend",
    emoji: "💬",
    label: "Friendly",
    prompt: "Be warm, casual and encouraging, like a smart friend. Keep it conversational and light.",
  },
});

export const LANGUAGES = Object.freeze([
  { id: "English", label: "🇬🇧 English" },
  { id: "Bangla (Bengali)", label: "🇧🇩 বাংলা" },
  { id: "Hindi", label: "🇮🇳 हिन्दी" },
  { id: "Arabic", label: "🇸🇦 العربية" },
  { id: "Spanish", label: "🇪🇸 Español" },
  { id: "French", label: "🇫🇷 Français" },
  { id: "German", label: "🇩🇪 Deutsch" },
  { id: "Chinese", label: "🇨🇳 中文" },
  { id: "auto", label: "🌐 Auto (match me)" },
]);

export const DEFAULT_SETTINGS = Object.freeze({
  persona: "default",
  language: "English",
  memory: true,
});

export function languageInstruction(language) {
  if (!language || language === "auto") {
    return "Reply in the same language the user writes in.";
  }
  return `Reply in ${language} unless the user explicitly asks for another language.`;
}

export function buildSystemPrompt({ base, persona, language, userName, isGroup, now = new Date() }) {
  const p = PERSONAS[persona] || PERSONAS.default;
  return [
    base,
    "",
    `Style: ${p.prompt}`,
    `Language: ${languageInstruction(language)}`,
    `Current date (UTC): ${now.toISOString().slice(0, 10)}.`,
    isGroup
      ? "You are in a group chat. User messages are prefixed with [Name]. Do not prefix your own replies."
      : userName
        ? `The user's name is ${userName}.`
        : "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}
