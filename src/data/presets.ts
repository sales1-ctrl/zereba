import type { DialectOption, SourceMode, VoiceOption } from "../types/tts";

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "Kore",
    label: "Kore",
    timbre: "Warm, clear alto",
    bestFor: "Daily Claude responses & narration",
  },
  {
    id: "Puck",
    label: "Puck",
    timbre: "Crisp, energetic tenor",
    bestFor: "Conversational dialogue & fast replies",
  },
  {
    id: "Charon",
    label: "Charon",
    timbre: "Deep, grounded baritone",
    bestFor: "Documentaries & technical briefings",
  },
  {
    id: "Fenrir",
    label: "Fenrir",
    timbre: "Direct, resonant voice",
    bestFor: "CLI alerts & short status updates",
  },
  {
    id: "Zephyr",
    label: "Zephyr",
    timbre: "Gentle, articulate timbre",
    bestFor: "Language tutoring & calm reading",
  },
];

export const DIALECT_OPTIONS: DialectOption[] = [
  {
    id: "asmara",
    label: "Asmara Conversational",
    regionNote: "Eritrean highland Tigrigna",
  },
  {
    id: "tigray",
    label: "Tigray Highland",
    regionNote: "Northern Ethiopian Tigrigna",
  },
  {
    id: "broadcast",
    label: "Broadcast News",
    regionNote: "Measured newsroom delivery",
  },
  {
    id: "tutor",
    label: "Clear Fidel Tutor",
    regionNote: "Enunciated syllable pacing",
  },
];

export interface PromptPreset {
  id: string;
  label: string;
  mode: SourceMode;
  description: string;
  text: string;
}

export const PROMPT_PRESETS: PromptPreset[] = [
  {
    id: "greeting",
    label: "Tigrigna Greeting",
    mode: "tigrigna",
    description: "Native Ge'ez script conversational welcome",
    text: "ሰላም! ከመይ ኣለኻ? ሎሚ ብዛዕባ ናይ ክሎድ ናይ ድምጺ መተሓላለፊ ንዛረብ። ዝኾነ ሕቶ እንተሃልዩካ ብትግርኛ ክምልሰልካ ድሉው እየ።",
  },
  {
    id: "claude-review",
    label: "Claude Code Summary",
    mode: "translate",
    description: "Translate an English Claude engineering reply to spoken Tigrigna",
    text: "I reviewed `authMiddleware.ts` and found two issues:\n\n1. The JWT expiration check uses seconds instead of milliseconds.\n2. Missing `401` fallback when the refresh token is revoked.\n\nI updated both checks and all 14 integration tests now pass.",
  },
  {
    id: "claude-tigrigna-reply",
    label: "Claude Technical Tigrigna",
    mode: "tigrigna",
    description: "Direct technical explanation written in Tigrigna Ge'ez",
    text: "እቲ ናይ ዳታቤዝ ሕቶ ብግቡእ ተመሓይሹ ኣሎ። ቅድሚ ሕጂ ዝነበረ ናይ ምድንጓይ ጸገም ብምኽንያት ዘይተወደበ ኢንዴክስ እዩ ነይሩ። ሕጂ ግን ብቕልጡፍ ይሰርሕ ኣሎ።",
  },
  {
    id: "daily-brief",
    label: "Claude Morning Briefing",
    mode: "translate",
    description: "Translate a structured morning assistant update",
    text: "Good morning! You have three priority items today: a design review at 10:00 AM, two pull requests waiting for approval, and a server deployment check before 4:00 PM.",
  },
];

export interface FidelRow {
  consonant: string;
  latinBase: string;
  feature: string;
  forms: [string, string, string, string, string, string, string];
  phonetics: [string, string, string, string, string, string, string];
}

export const VOWEL_ORDERS = [
  { order: "1st · ግዕዝ", vowel: "ä", example: "uh/e" },
  { order: "2nd · ካዕብ", vowel: "u", example: "oo" },
  { order: "3rd · ሳልስ", vowel: "i", example: "ee" },
  { order: "4th · ራብዕ", vowel: "a", example: "ah" },
  { order: "5th · ኃምስ", vowel: "e", example: "ay" },
  { order: "6th · ሳድስ", vowel: "ə / -", example: "ih / stop" },
  { order: "7th · ሳብዕ", vowel: "o", example: "oh" },
] as const;

export const TIGRIGNA_FIDEL_MATRIX: FidelRow[] = [
  {
    consonant: "ሰ",
    latinBase: "s",
    feature: "Alveolar fricative",
    forms: ["ሰ", "ሱ", "ሲ", "ሳ", "ሴ", "ስ", "ሶ"],
    phonetics: ["sä", "su", "si", "sa", "se", "sə", "so"],
  },
  {
    consonant: "ሐ",
    latinBase: "ḥ",
    feature: "Pharyngeal fricative (core Tigrigna)",
    forms: ["ሐ", "ሑ", "ሒ", "ሓ", "ሔ", "ሕ", "ሖ"],
    phonetics: ["ḥä", "ḥu", "ḥi", "ḥa", "ḥe", "ḥə", "ḥo"],
  },
  {
    consonant: "ቀ",
    latinBase: "q",
    feature: "Uvular ejective stop",
    forms: ["ቀ", "ቁ", "ቂ", "ቃ", "ቄ", "ቅ", "ቆ"],
    phonetics: ["qä", "qu", "qi", "qa", "qe", "qə", "qo"],
  },
  {
    consonant: "ተ",
    latinBase: "t",
    feature: "Dental stop",
    forms: ["ተ", "ቱ", "ቲ", "ታ", "ቴ", "ት", "ቶ"],
    phonetics: ["tä", "tu", "ti", "ta", "te", "tə", "to"],
  },
  {
    consonant: "ነ",
    latinBase: "n",
    feature: "Alveolar nasal",
    forms: ["ነ", "ኑ", "ኒ", "ና", "ኔ", "ን", "ኖ"],
    phonetics: ["nä", "nu", "ni", "na", "ne", "nə", "no"],
  },
  {
    consonant: "ከ",
    latinBase: "k",
    feature: "Velar stop",
    forms: ["ከ", "ኩ", "ኪ", "ካ", "ኬ", "ክ", "ኮ"],
    phonetics: ["kä", "ku", "ki", "ka", "ke", "kə", "ko"],
  },
  {
    consonant: "ኸ",
    latinBase: "x",
    feature: "Spirantized k (post-vocalic Tigrigna)",
    forms: ["ኸ", "ኹ", "ኺ", "ኻ", "ኼ", "ኽ", "ኾ"],
    phonetics: ["xä", "xu", "xi", "xa", "xe", "xə", "xo"],
  },
  {
    consonant: "ዐ",
    latinBase: "ʿ",
    feature: "Voiced pharyngeal fricative",
    forms: ["ዐ", "ዑ", "ዒ", "ዓ", "ዔ", "ዕ", "ዖ"],
    phonetics: ["ʿä", "ʿu", "ʿi", "ʿa", "ʿe", "ʿə", "ʿo"],
  },
  {
    consonant: "ጠ",
    latinBase: "ṭ",
    feature: "Alveolar ejective stop",
    forms: ["ጠ", "ጡ", "ጢ", "ጣ", "ጤ", "ጥ", "ጦ"],
    phonetics: ["ṭä", "ṭu", "ṭi", "ṭa", "ṭe", "ṭə", "ṭo"],
  },
  {
    consonant: "ጨ",
    latinBase: "č̣",
    feature: "Palatal ejective affricate",
    forms: ["ጨ", "ጩ", "ጪ", "ጫ", "ጬ", "ጭ", "ጮ"],
    phonetics: ["č̣ä", "č̣u", "č̣i", "č̣a", "č̣e", "č̣ə", "č̣o"],
  },
  {
    consonant: "ጸ",
    latinBase: "ṣ",
    feature: "Alveolar ejective fricative",
    forms: ["ጸ", "ጹ", "ጺ", "ጻ", "ጼ", "ጽ", "ጾ"],
    phonetics: ["ṣä", "ṣu", "ṣi", "ṣa", "ṣe", "ṣə", "ṣo"],
  },
  {
    consonant: "ገ",
    latinBase: "g",
    feature: "Velar voiced stop",
    forms: ["ገ", "ጉ", "ጊ", "ጋ", "ጌ", "ግ", "ጎ"],
    phonetics: ["gä", "gu", "gi", "ga", "ge", "gə", "go"],
  },
];

export const COMMON_CLAUDE_PHRASES = [
  { fidel: "ሰላም", phonetic: "Selam", gloss: "Hello / Peace" },
  { fidel: "ከመይ ኣለኻ", phonetic: "Kemey alekha", gloss: "How are you? (m.)" },
  { fidel: "ከመይ ኣለኺ", phonetic: "Kemey alekhi", gloss: "How are you? (f.)" },
  { fidel: "የቐንየለይ", phonetic: "Yeqenyeley", gloss: "Thank you" },
  { fidel: "ጸገም የብሉን", phonetic: "Tsegem yeblun", gloss: "No problem" },
  { fidel: "ብትግርኛ ተዛረብ", phonetic: "Btigrigna tezareb", gloss: "Speak in Tigrigna" },
  { fidel: "ጽቡቕ ስራሕ", phonetic: "Tsbuq srah", gloss: "Good work" },
  { fidel: "ደሓን ዶ", phonetic: "Dehan do", gloss: "Is everything alright?" },
];
