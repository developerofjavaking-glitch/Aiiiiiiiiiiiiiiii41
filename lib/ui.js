// Settings screens + keyboards.
import { BOT } from "./config.js";
import { LANGUAGES, PERSONAS } from "./personas.js";

const chunkRows = (buttons, size) => {
  const rows = [];
  for (let i = 0; i < buttons.length; i += size) rows.push(buttons.slice(i, i + size));
  return rows;
};

export function settingsView(view, { settings, env }) {
  const persona = PERSONAS[settings.persona] || PERSONAS.default;
  const language = LANGUAGES.find((l) => l.id === settings.language)?.label || settings.language;
  const back = [{ text: "⬅️ Back", callback_data: "s:main" }];

  if (view === "persona") {
    const buttons = Object.values(PERSONAS).map((p) => ({
      text: `${p.id === settings.persona ? "✅ " : ""}${p.emoji} ${p.label}`,
      callback_data: `p:${p.id}`,
    }));
    return { text: "🎭 *Choose a persona*\nThis changes how Boom AI answers.", keyboard: [...chunkRows(buttons, 2), back] };
  }

  if (view === "lang") {
    const buttons = LANGUAGES.map((l, i) => ({
      text: `${l.id === settings.language ? "✅ " : ""}${l.label}`,
      callback_data: `l:${i}`,
    }));
    return {
      text: "🌐 *Choose a reply language*\nTip: use `/lang <any language>` for others, e.g. `/lang Japanese`.",
      keyboard: [...chunkRows(buttons, 2), back],
    };
  }

  const memoryLine = settings.memory && env.memoryMessages > 0 ? `ON (last ${env.memoryMessages} messages)` : "OFF";
  return {
    text: [
      "⚙️ *Settings*",
      "",
      `🎭 Persona: *${persona.emoji} ${persona.label}*`,
      `🌐 Language: *${language}*`,
      `🧠 Model: \`${env.model}\``,
      `💾 Memory: *${memoryLine}*`,
    ].join("\n"),
    keyboard: [
      [
        { text: "🎭 Persona", callback_data: "s:persona" },
        { text: "🌐 Language", callback_data: "s:lang" },
      ],
      [{ text: settings.memory ? "💾 Memory: ON" : "💾 Memory: OFF", callback_data: "mem" }],
      [{ text: "🧹 New chat (clear memory)", callback_data: "reset" }],
    ],
  };
}

export const answerKeyboard = () => [
  [
    { text: "🔄 Regenerate", callback_data: "regen" },
    { text: "🧹 New chat", callback_data: "reset" },
  ],
];

export function welcomeText(firstName) {
  return [
    `👋 *Welcome${firstName ? " " + firstName : ""} to ${BOT.name}!*`,
    "",
    `_${BOT.tagline}_`,
    "",
    "I'm a fast AI assistant that remembers your conversation, speaks your language and adapts to your style.",
    "",
    "✨ Ask me anything, write code, translate, summarize or brainstorm.",
    "⚙️ Personalize me with /settings • 📖 See all commands with /help",
  ].join("\n");
}

export function helpText(isAdmin) {
  const lines = [
    `📖 *${BOT.name} commands*`,
    "",
    "*Chat*",
    "/new - Start a fresh conversation (clears memory)",
    "/translate `<language> <text>` - Translate text (or reply to a message)",
    "/summarize `<text>` - Summarize text (or reply to a message)",
    "",
    "*Personalize*",
    "/settings - Persona, language & memory panel",
    "/persona `[name]` - Coder, Teacher, Writer, Analyst, Concise, Friendly",
    "/lang `[language]` - Choose the reply language",
    "/model - Which AI model I use",
    "",
    "*Info & privacy*",
    "/status - Bot health and your current setup",
    "/ping - Latency check",
    "/id - Your Telegram user & chat IDs",
    "/privacy - What is stored about you",
    "/forget - Delete your stored data",
    "/about - About Boom AI",
  ];
  if (isAdmin) {
    lines.push("", "*Admin*", "/stats - Usage statistics", "/broadcast `<text>` - Message every user");
  }
  lines.push("", "In groups, mention me or reply to my messages.");
  return lines.join("\n");
}

export const BOT_COMMANDS = [
  { command: "start", description: "Welcome & quick start" },
  { command: "help", description: "Show all commands" },
  { command: "new", description: "Start a fresh conversation" },
  { command: "settings", description: "Persona, language & memory" },
  { command: "persona", description: "Change answer style" },
  { command: "lang", description: "Change reply language" },
  { command: "translate", description: "Translate text" },
  { command: "summarize", description: "Summarize text" },
  { command: "status", description: "Bot status" },
  { command: "ping", description: "Latency check" },
  { command: "privacy", description: "What data is stored" },
  { command: "forget", description: "Delete my data" },
  { command: "about", description: "About Boom AI" },
];
