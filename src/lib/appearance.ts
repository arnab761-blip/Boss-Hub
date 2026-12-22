export type ChatInterfaceStyle =
  | "messenger"
  | "telegram"
  | "whatsapp"
  | "instagram"
  | "discord";

export type ColorThemePreset =
  | "aura"
  | "ocean"
  | "sunset"
  | "emerald"
  | "royal"
  | "noir";

export interface WordEffectRule {
  id: string;
  word: string;
  emoji: string;
}

export interface InterfaceMeta {
  id: ChatInterfaceStyle;
  name: string;
  tagline: string;
  accentHex: string;
  previewBg: string;
  previewBubbleSelf: string;
  previewBubbleOther: string;
}

export interface ThemeMeta {
  id: ColorThemePreset;
  name: string;
  description: string;
  swatch: string;
}

export const INTERFACE_STYLES: InterfaceMeta[] = [
  {
    id: "messenger",
    name: "Messenger",
    tagline: "Airy floating glass & soft rounded bubbles",
    accentHex: "#2563EB",
    previewBg: "linear-gradient(135deg, #dbeafe, #ede9fe)",
    previewBubbleSelf: "linear-gradient(135deg, #2563eb, #7c3aed)",
    previewBubbleOther: "#ffffff",
  },
  {
    id: "telegram",
    name: "Telegram",
    tagline: "Clean sky-teal tone, sharp tails & inline time",
    accentHex: "#2AABEE",
    previewBg: "linear-gradient(135deg, #cfe8f7, #d6f0e5)",
    previewBubbleSelf: "#effdde",
    previewBubbleOther: "#ffffff",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    tagline: "Classic emerald-green bubbles & subtle dot wall",
    accentHex: "#10B981",
    previewBg: "linear-gradient(135deg, #e7e1d5, #d9e4dc)",
    previewBubbleSelf: "#d9fdd3",
    previewBubbleOther: "#ffffff",
  },
  {
    id: "instagram",
    name: "Instagram",
    tagline: "Airy pill bubbles & sunset gradient DMs",
    accentHex: "#E1306C",
    previewBg: "linear-gradient(135deg, #fdf2f8, #f5f3ff)",
    previewBubbleSelf: "linear-gradient(135deg, #f58529, #dd2a7b, #8134af)",
    previewBubbleOther: "#f1f5f9",
  },
  {
    id: "discord",
    name: "Discord",
    tagline: "Structured # channels & full-width message rows",
    accentHex: "#5865F2",
    previewBg: "linear-gradient(135deg, #313338, #2b2d31)",
    previewBubbleSelf: "#5865f2",
    previewBubbleOther: "#383a40",
  },
];

export const COLOR_THEMES: ThemeMeta[] = [
  {
    id: "aura",
    name: "Aura Glow",
    description: "Sky blue, violet & cyan silk",
    swatch: "linear-gradient(135deg, #38bdf8, #6366f1, #a855f7)",
  },
  {
    id: "ocean",
    name: "Ocean Mist",
    description: "Deep sapphire, aqua & seafoam",
    swatch: "linear-gradient(135deg, #0284c7, #06b6d4, #2dd4bf)",
  },
  {
    id: "sunset",
    name: "Sunset Velvet",
    description: "Amber, coral, rose & magenta",
    swatch: "linear-gradient(135deg, #f97316, #ec4899, #8b5cf6)",
  },
  {
    id: "emerald",
    name: "Emerald Luxe",
    description: "Mint, jade & deep teal forest",
    swatch: "linear-gradient(135deg, #10b981, #059669, #0d9488)",
  },
  {
    id: "royal",
    name: "Royal Indigo",
    description: "Indigo, gold amber & plum",
    swatch: "linear-gradient(135deg, #4338ca, #7c3aed, #f59e0b)",
  },
  {
    id: "noir",
    name: "Noir Minimal",
    description: "Sleek monochrome slate & silver",
    swatch: "linear-gradient(135deg, #0f172a, #475569, #94a3b8)",
  },
];

export const DEFAULT_WORD_EFFECTS: WordEffectRule[] = [
  { id: "we_congrats", word: "congrats", emoji: "🎉" },
  { id: "we_congrats_bn", word: "অভিনন্দন", emoji: "🎉" },
  { id: "we_love", word: "love", emoji: "❤️" },
  { id: "we_love_bn", word: "ভালোবাসা", emoji: "❤️" },
  { id: "we_fire", word: "fire", emoji: "🔥" },
  { id: "we_kop", word: "kop", emoji: "🔥" },
  { id: "we_kop_bn", word: "কোপ", emoji: "🔥" },
  { id: "we_haha", word: "haha", emoji: "😂" },
  { id: "we_haha_bn", word: "হাহা", emoji: "😂" },
  { id: "we_done", word: "done", emoji: "✅" },
  { id: "we_launch", word: "launch", emoji: "🚀" },
  { id: "we_boss", word: "boss", emoji: "👑" },
];

export const SUGGESTED_EMOJIS = [
  "🎉",
  "❤️",
  "🔥",
  "😂",
  "😍",
  "🚀",
  "👑",
  "💎",
  "✨",
  "🥳",
  "💯",
  "⚡",
  "🤝",
  "👏",
  "💸",
  "⭐",
];

const LS_INTERFACE = "boss-hub-interface";
const LS_THEME_PRESET = "boss-hub-theme-preset";
const LS_WORD_EFFECTS = "boss-hub-word-effects";
const LS_WORD_EFFECTS_ENABLED = "boss-hub-word-effects-enabled";

export function loadInterfaceStyle(): ChatInterfaceStyle {
  try {
    const val = localStorage.getItem(LS_INTERFACE);
    if (INTERFACE_STYLES.some((i) => i.id === val)) {
      return val as ChatInterfaceStyle;
    }
  } catch {
    // ignore
  }
  return "messenger";
}

export function saveInterfaceStyle(style: ChatInterfaceStyle): void {
  try {
    localStorage.setItem(LS_INTERFACE, style);
  } catch {
    // ignore
  }
}

export function loadColorTheme(): ColorThemePreset {
  try {
    const val = localStorage.getItem(LS_THEME_PRESET);
    if (COLOR_THEMES.some((t) => t.id === val)) {
      return val as ColorThemePreset;
    }
  } catch {
    // ignore
  }
  return "aura";
}

export function saveColorTheme(theme: ColorThemePreset): void {
  try {
    localStorage.setItem(LS_THEME_PRESET, theme);
  } catch {
    // ignore
  }
}

export function loadWordEffects(): WordEffectRule[] {
  try {
    const raw = localStorage.getItem(LS_WORD_EFFECTS);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is WordEffectRule =>
            typeof item === "object" &&
            item !== null &&
            typeof (item as WordEffectRule).word === "string" &&
            typeof (item as WordEffectRule).emoji === "string"
        );
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_WORD_EFFECTS;
}

export function saveWordEffects(rules: WordEffectRule[]): void {
  try {
    localStorage.setItem(LS_WORD_EFFECTS, JSON.stringify(rules));
  } catch {
    // ignore
  }
}

export function loadWordEffectsEnabled(): boolean {
  try {
    const val = localStorage.getItem(LS_WORD_EFFECTS_ENABLED);
    if (val === "false") return false;
  } catch {
    // ignore
  }
  return true;
}

export function saveWordEffectsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(LS_WORD_EFFECTS_ENABLED, String(enabled));
  } catch {
    // ignore
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches ASCII keywords on word boundaries and Unicode/Bangla keywords safely as substrings.
 */
export function matchWordEffect(
  text: string,
  rules: WordEffectRule[]
): WordEffectRule | null {
  if (!text || rules.length === 0) return null;
  const lower = text.toLowerCase();

  for (const rule of rules) {
    const kw = rule.word.trim().toLowerCase();
    if (!kw) continue;
    const isAsciiOnly = /^[a-z0-9\s]+$/i.test(kw);
    if (isAsciiOnly) {
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(kw)}([^a-z0-9]|$)`, "i");
      if (re.test(lower)) return rule;
    } else if (lower.includes(kw)) {
      return rule;
    }
  }
  return null;
}
