import "dotenv/config";
import express, { type Request, type Response } from "express";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

// Bridge security and chunking settings
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN;
const CHUNK_LIMIT = 3500; // max characters per synthesis call
const MAX_TOTAL_CHARS = 20000; // hard ceiling per request (about 6 chunks)
const SENTENCE_RE = /[^.!?።፧\u1362\u1363]+[.!?።፧\u1362\u1363]*\s*/g;

type VoiceName = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
type DialectKey = "asmara" | "tigray" | "broadcast" | "tutor";
type SourceMode = "auto" | "tigrigna" | "translate";
type ModelTier = "lite" | "studio";

interface WordBreakdownItem {
  fidel: string;
  phonetic: string;
  gloss: string;
}

interface LinguisticResult {
  cleanedInput: string;
  detectedLanguage: "tigrigna" | "english" | "mixed";
  tigrignaScript: string;
  transliteration: string;
  wordBreakdown: WordBreakdownItem[];
}

interface CachedClip {
  id: string;
  wavBuffer: Buffer;
  createdAt: string;
  durationSeconds: number;
}

interface BridgeClipEvent {
  id: string;
  source: string;
  originalPreview: string;
  tigrignaScript: string;
  transliteration: string;
  wordBreakdown: WordBreakdownItem[];
  voice: VoiceName;
  dialect: DialectKey;
  modelTier: ModelTier;
  audioUrl: string;
  durationSeconds: number;
  byteLength: number;
  elapsedMs: number;
  createdAt: string;
}

const VALID_VOICES: ReadonlySet<string> = new Set([
  "Kore",
  "Puck",
  "Charon",
  "Fenrir",
  "Zephyr",
]);

const DIALECT_STYLE_MAP: Record<DialectKey, string> = {
  asmara:
    "Speak in authentic Eritrean Tigrigna (Asmara highland accent), natural conversational pace, crisp ejective consonants and clear Ge'ez vowel distinctions.",
  tigray:
    "Speak in authentic Tigrigna (Tigray highland cadence), warm natural rhythm, clear ejective and pharyngeal consonants.",
  broadcast:
    "Speak in Tigrigna news broadcast register, authoritative and measured cadence, crisp syllable articulation.",
  tutor:
    "Speak in clear, patient Tigrigna language-tutor pace, enunciating every Ge'ez syllable distinctly with natural pauses.",
};

class GeminiAuthError extends Error {
  status: number;
  code: string;
  hint: string;

  constructor(status: number, code: string, message: string, hint: string) {
    super(message);
    this.name = "GeminiAuthError";
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

function getAiClient(): GoogleGenAI {
  const rawGeminiKey = process.env.GEMINI_API_KEY;
  const rawGoogleKey = process.env.GOOGLE_API_KEY;
  const keySource =
    rawGeminiKey !== undefined && rawGeminiKey !== ""
      ? "GEMINI_API_KEY"
      : rawGoogleKey !== undefined && rawGoogleKey !== ""
        ? "GOOGLE_API_KEY"
        : "none";

  const rawKey = (rawGeminiKey ?? rawGoogleKey ?? "");
  const trimmed = rawKey.trim();
  const hadOuterQuotes =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"));
  const apiKey = trimmed.replace(/^["']|["']$/g, "");

  if (!apiKey) {
    console.warn(
      `[getAiClient] Auth precheck failed: neither GEMINI_API_KEY nor GOOGLE_API_KEY is set or non-empty (source=${keySource}).`
    );
    throw new GeminiAuthError(
      503,
      "GEMINI_API_KEY_MISSING",
      "Server Gemini API key is missing.",
      "Set a valid GEMINI_API_KEY in Settings > Secrets and reload the preview."
    );
  }

  if (apiKey === "MY_GEMINI_API_KEY" || apiKey === "YOUR_API_KEY") {
    console.warn(
      `[getAiClient] Auth precheck failed: ${keySource} contains an unconfigured template placeholder.`
    );
    throw new GeminiAuthError(
      401,
      "GEMINI_API_KEY_PLACEHOLDER",
      "Server Gemini API key is still set to the template placeholder.",
      "Replace the placeholder with a real Gemini API key in Settings > Secrets."
    );
  }

  if (
    apiKey.startsWith("ya29.") ||
    apiKey.startsWith("Bearer ") ||
    apiKey.startsWith("auth_tokens/")
  ) {
    const tokenKind = apiKey.startsWith("ya29.")
      ? "OAuth access token (ya29.*)"
      : apiKey.startsWith("Bearer ")
        ? "Bearer header string"
        : "ephemeral live token";
    console.warn(
      `[getAiClient] Auth precheck failed: ${keySource} is a ${tokenKind} (length=${apiKey.length}) instead of a Gemini API key.`
    );
    throw new GeminiAuthError(
      401,
      "ACCESS_TOKEN_TYPE_UNSUPPORTED",
      `Unsupported credential type in ${keySource}: received a ${tokenKind} instead of an API key.`,
      "Use a standard Gemini API key (starts with AIza...) in Settings > Secrets."
    );
  }

  const hasInternalWhitespace = /\s/.test(apiKey);
  const startsWithAIza = apiKey.startsWith("AIza");

  if (hasInternalWhitespace || apiKey.length < 20) {
    console.warn(
      `[getAiClient] Auth precheck failed: ${keySource} appears malformed (length=${apiKey.length}, hasInternalWhitespace=${hasInternalWhitespace}, hadOuterQuotes=${hadOuterQuotes}, startsWithAIza=${startsWithAIza}).`
    );
    throw new GeminiAuthError(
      401,
      "GEMINI_API_KEY_MALFORMED",
      `Server ${keySource} appears malformed (length ${apiKey.length}${hasInternalWhitespace ? ", contains whitespace/newlines" : ""}).`,
      "Re-paste a clean Gemini API key (starts with AIza...) with no spaces or quotes in Settings > Secrets."
    );
  }

  if (!startsWithAIza || hadOuterQuotes) {
    console.warn(
      `[getAiClient] Key format notice: source=${keySource}, length=${apiKey.length}, startsWithAIza=${startsWithAIza}, hadOuterQuotes=${hadOuterQuotes}.`
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: "v1beta",
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isTransientGeminiError(error: unknown): boolean {
  if (error instanceof GeminiAuthError) return false;
  const raw = error instanceof Error ? error.message : String(error || "");
  if (
    raw.includes("UNAUTHENTICATED") ||
    raw.includes("ACCESS_TOKEN_TYPE_UNSUPPORTED") ||
    raw.includes("API_KEY_INVALID") ||
    raw.includes("API key not valid") ||
    raw.includes("PERMISSION_DENIED") ||
    raw.includes("INVALID_ARGUMENT") ||
    raw.includes("NOT_FOUND")
  ) {
    return false;
  }
  return (
    raw.includes("RESOURCE_EXHAUSTED") ||
    raw.includes("429") ||
    raw.includes("503") ||
    raw.includes("502") ||
    raw.includes("504") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("DEADLINE_EXCEEDED") ||
    raw.includes("ECONNRESET") ||
    raw.includes("ETIMEDOUT") ||
    raw.includes("fetch failed")
  );
}

async function withGeminiRetry<T>(
  operationName: string,
  fn: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isTransientGeminiError(error)) {
        throw error;
      }
      const baseDelay = 500 * Math.pow(2, attempt - 1);
      const jitter = Math.floor(Math.random() * 200);
      const delayMs = baseDelay + jitter;
      console.warn(
        `[withGeminiRetry] ${operationName} failed transiently on attempt ${attempt}/${maxAttempts}; retrying in ${delayMs}ms.`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function formatGeminiError(
  error: unknown,
  fallback: string
): {
  status: number;
  code: string;
  message: string;
  hint: string;
  retryable: boolean;
} {
  if (error instanceof GeminiAuthError) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
      hint: error.hint,
      retryable: false,
    };
  }

  const raw = error instanceof Error ? error.message : String(error || fallback);

  if (
    raw.includes("ACCESS_TOKEN_TYPE_UNSUPPORTED") ||
    raw.includes("UNAUTHENTICATED")
  ) {
    return {
      status: 401,
      code: "ACCESS_TOKEN_TYPE_UNSUPPORTED",
      message:
        "Gemini API rejected the server credential (401 UNAUTHENTICATED: invalid key or unsupported token type).",
      hint: "Open Settings > Secrets and set a valid Gemini API key (AIza...), then reload the preview.",
      retryable: false,
    };
  }

  if (raw.includes("API_KEY_INVALID") || raw.includes("API key not valid")) {
    return {
      status: 401,
      code: "API_KEY_INVALID",
      message: "The configured GEMINI_API_KEY was rejected as invalid.",
      hint: "Verify your GEMINI_API_KEY in Settings > Secrets and ensure the Generative Language API is enabled.",
      retryable: false,
    };
  }

  if (raw.includes("PERMISSION_DENIED")) {
    return {
      status: 403,
      code: "PERMISSION_DENIED",
      message:
        "Gemini API denied access for this key (403 PERMISSION_DENIED).",
      hint: "Check key restrictions and API permissions in Settings > Secrets.",
      retryable: false,
    };
  }

  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      code: "RESOURCE_EXHAUSTED",
      message:
        "Gemini API rate limit or quota exceeded after automatic retries (429).",
      hint: "Wait a few seconds before retrying or upgrade your key tier in Settings > Secrets.",
      retryable: true,
    };
  }

  if (raw.includes("NOT_FOUND") || raw.includes("404")) {
    return {
      status: 404,
      code: "MODEL_NOT_FOUND",
      message: "Requested Gemini model or endpoint was not found (404).",
      hint: "Verify the configured model identifier in server.ts.",
      retryable: false,
    };
  }

  if (isTransientGeminiError(error)) {
    return {
      status: 503,
      code: "UPSTREAM_UNAVAILABLE",
      message:
        "Gemini service was temporarily unavailable after automatic retries.",
      hint: "Try synthesizing again in a moment.",
      retryable: true,
    };
  }

  return {
    status: 500,
    code: "SYNTHESIS_ERROR",
    message: raw || fallback,
    hint: "Check server logs for details and retry.",
    retryable: false,
  };
}

// LRU-style bounded cache for generated WAV files
const clipCache = new Map<string, CachedClip>();
const MAX_CACHED_CLIPS = 50;

function storeClip(id: string, wavBuffer: Buffer, durationSeconds: number): void {
  if (clipCache.size >= MAX_CACHED_CLIPS) {
    const oldestKey = clipCache.keys().next().value;
    if (oldestKey) clipCache.delete(oldestKey);
  }
  clipCache.set(id, {
    id,
    wavBuffer,
    createdAt: new Date().toISOString(),
    durationSeconds,
  });
}

function estimateWavDurationSeconds(wavBuffer: Buffer): number {
  if (wavBuffer.length <= 44) return 0;
  // Standard RIFF WAV header: byteRate at offset 28 (4 bytes LE)
  const isRiff =
    wavBuffer.toString("ascii", 0, 4) === "RIFF" &&
    wavBuffer.toString("ascii", 8, 12) === "WAVE";
  const byteRate = isRiff ? wavBuffer.readUInt32LE(28) : 48000;
  const effectiveRate = byteRate > 0 ? byteRate : 48000;
  const dataSize = wavBuffer.length - 44;
  return Number((dataSize / effectiveRate).toFixed(2));
}

function stripMarkdownNoise(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " [code snippet] ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~>]+/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function countEthiopicChars(text: string): number {
  const matches = text.match(/[\u1200-\u137F]/g);
  return matches ? matches.length : 0;
}

// Split text at sentence ends so no clip stops mid-sentence.
// A sentence longer than the limit is cut at the last space before the limit.
export function chunkText(text: string, limit = CHUNK_LIMIT): string[] {
  const sentences = text.match(SENTENCE_RE) ?? [text];
  const chunks: string[] = [];
  let current = "";

  for (let sentence of sentences) {
    while (sentence.length > limit) {
      const cut = sentence.lastIndexOf(" ", limit);
      const at = cut > 0 ? cut : limit;
      if (current.trim()) chunks.push(current.trim());
      current = "";
      chunks.push(sentence.slice(0, at).trim());
      sentence = sentence.slice(at).trim();
    }
    if ((current + sentence).length > limit) {
      if (current.trim()) chunks.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(Boolean);
}

function concatWavBuffers(buffers: Buffer[]): Buffer {
  if (buffers.length === 0) return Buffer.alloc(0);
  if (buffers.length === 1) return buffers[0];

  const first = buffers[0];
  const headerLen = first.length >= 44 ? 44 : 0;
  if (
    headerLen === 0 ||
    first.toString("ascii", 0, 4) !== "RIFF" ||
    first.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return Buffer.concat(buffers);
  }

  const header = Buffer.from(first.subarray(0, 44));
  const pcmSlices = buffers.map((buf) =>
    buf.length > 44 && buf.toString("ascii", 0, 4) === "RIFF"
      ? buf.subarray(44)
      : buf
  );
  const totalPcmBytes = pcmSlices.reduce((sum, slice) => sum + slice.length, 0);

  header.writeUInt32LE(36 + totalPcmBytes, 4);
  header.writeUInt32LE(totalPcmBytes, 40);

  return Buffer.concat([header, ...pcmSlices]);
}

function isAuthorizedBridgeRequest(req: Request): boolean {
  if (!BRIDGE_TOKEN) return true;
  const authHeader = req.header("authorization") || "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const providedToken =
    req.header("x-bridge-token") || (bearerMatch ? bearerMatch[1] : "");
  if (!providedToken) return false;
  const expected = Buffer.from(BRIDGE_TOKEN, "utf8");
  const provided = Buffer.from(providedToken.trim(), "utf8");
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(expected, provided);
}

async function prepareTigrignaText(
  ai: GoogleGenAI,
  rawText: string,
  sourceMode: SourceMode,
  dialect: DialectKey
): Promise<LinguisticResult> {
  const cleanedInput = stripMarkdownNoise(rawText);
  const ethiopicCount = countEthiopicChars(cleanedInput);
  const effectiveMode: "tigrigna" | "translate" =
    sourceMode === "auto"
      ? ethiopicCount >= Math.max(3, cleanedInput.length * 0.25)
        ? "tigrigna"
        : "translate"
      : sourceMode;

  const dialectNote =
    dialect === "tigray"
      ? "Use natural Tigray Tigrigna phrasing where idiomatic."
      : "Use natural Eritrean (Asmara) Tigrigna phrasing where idiomatic.";

  const systemInstruction =
    effectiveMode === "tigrigna"
      ? `You are a Tigrigna (ትግርኛ) linguist and speech-preparation engine for Claude voice output.
The user provided Tigrigna text (possibly mixed with technical terms or Claude markdown artifacts).
Your job:
1. Produce clean, natural spoken Tigrigna in Ge'ez script (ፊደል) suitable for text-to-speech.
2. Convert any embedded digits, acronyms, or English technical terms into natural spoken Tigrigna equivalents if brief, or preserve clear pronunciation cues.
3. Provide an accurate Latin phonetic transliteration (e.g., "Selam! Kemey alekha?").
4. Break down up to 10 key words/phrases into { fidel, phonetic, gloss } in English.
Never output Amharic—strictly Tigrigna (ትግርኛ). ${dialectNote}`
      : `You are a Tigrigna (ትግርኛ) translator and speech-preparation engine acting as a voice layer for Claude AI responses.
The user provided an English or mixed Claude AI response.
Your job:
1. Translate the core meaning accurately into natural, idiomatic spoken Tigrigna (ትግርኛ) using Ge'ez script (ፊደል). Strictly use Tigrigna grammar and vocabulary (e.g., ኣሎ/የለን, ከመይ, የቐንየለይ, ብዛዕባ, ከምዚ, ንምንታይ, ጽቡቕ), NEVER Amharic.
2. Keep the spoken output crisp, natural, and well-punctuated for audio listening. If there were code blocks, summarize what the code does briefly in Tigrigna rather than reading raw syntax.
3. Provide an accurate Latin phonetic transliteration of the Tigrigna text.
4. Break down up to 10 key Tigrigna words/phrases into { fidel, phonetic, gloss }.
${dialectNote}`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: cleanedInput,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: {
            type: Type.STRING,
            description: "One of: tigrigna, english, mixed",
          },
          tigrignaScript: {
            type: Type.STRING,
            description:
              "Natural spoken Tigrigna text in Ge'ez (Ethiopic) script ready for TTS.",
          },
          transliteration: {
            type: Type.STRING,
            description:
              "Readable Latin phonetic transliteration of the Tigrigna speech.",
          },
          wordBreakdown: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                fidel: { type: Type.STRING },
                phonetic: { type: Type.STRING },
                gloss: { type: Type.STRING },
              },
              required: ["fidel", "phonetic", "gloss"],
            },
          },
        },
        required: [
          "detectedLanguage",
          "tigrignaScript",
          "transliteration",
          "wordBreakdown",
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? "{}").trim()) as Partial<LinguisticResult>;
  const lang =
    parsed.detectedLanguage === "tigrigna" ||
    parsed.detectedLanguage === "english" ||
    parsed.detectedLanguage === "mixed"
      ? parsed.detectedLanguage
      : effectiveMode === "tigrigna"
        ? "tigrigna"
        : "english";

  return {
    cleanedInput,
    detectedLanguage: lang,
    tigrignaScript: (parsed.tigrignaScript || cleanedInput).trim(),
    transliteration: (parsed.transliteration || "").trim(),
    wordBreakdown: Array.isArray(parsed.wordBreakdown)
      ? parsed.wordBreakdown.slice(0, 12)
      : [],
  };
}

async function synthesizeTigrignaWav(
  ai: GoogleGenAI,
  tigrignaText: string,
  voice: VoiceName,
  dialect: DialectKey,
  modelTier: ModelTier,
  customStyle?: string
): Promise<Buffer> {
  const model =
    modelTier === "studio"
      ? "gemini-3.8-flash-tts"
      : "gemini-3.8-flash-lite-tts";

  const baseStyle = DIALECT_STYLE_MAP[dialect] || DIALECT_STYLE_MAP.asmara;
  const stylePrompt = customStyle?.trim()
    ? `${baseStyle} Additional tone direction: ${customStyle.trim()}`
    : baseStyle;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: tigrignaText,
            speechMetadata: {
              style: stylePrompt,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: voice },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

  if (!base64Audio) {
    throw new Error("The speech synthesis model returned no audio data.");
  }

  return Buffer.from(base64Audio, "base64");
}

function extractClaudeText(payload: Record<string, unknown>): string {
  if (typeof payload.text === "string" && payload.text.trim()) {
    return payload.text;
  }
  if (typeof payload.message === "string" && payload.message.trim()) {
    return payload.message;
  }
  if (
    typeof payload.last_assistant_message === "string" &&
    payload.last_assistant_message.trim()
  ) {
    return payload.last_assistant_message;
  }
  if (
    typeof payload.transcript_summary === "string" &&
    payload.transcript_summary.trim()
  ) {
    return payload.transcript_summary;
  }
  // Anthropic Messages API shape: { content: [{ type: "text", text: "..." }] }
  if (Array.isArray(payload.content)) {
    const joined = payload.content
      .filter(
        (block): block is { type?: string; text?: string } =>
          Boolean(block) && typeof block === "object"
      )
      .map((block) => (typeof block.text === "string" ? block.text : ""))
      .filter(Boolean)
      .join("\n\n");
    if (joined.trim()) return joined;
  }
  if (typeof payload.completion === "string" && payload.completion.trim()) {
    return payload.completion;
  }
  return "";
}

// SSE subscribers and recent bridge queue
const sseClients = new Set<Response>();
const recentBridgeClips: BridgeClipEvent[] = [];
const MAX_BRIDGE_HISTORY = 25;

function broadcastBridgeEvent(event: BridgeClipEvent): void {
  recentBridgeClips.unshift(event);
  if (recentBridgeClips.length > MAX_BRIDGE_HISTORY) {
    recentBridgeClips.length = MAX_BRIDGE_HISTORY;
  }
  const payload = `event: bridge_clip\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of sseClients) {
    client.write(payload);
  }
}

async function runPipeline(params: {
  text: string;
  sourceMode: SourceMode;
  dialect: DialectKey;
  voice: VoiceName;
  modelTier: ModelTier;
  customStyle?: string;
  skipAnalysis?: boolean;
  phoneticHint?: string;
}) {
  const startedAt = Date.now();
  const ai = getAiClient();

  let linguistic: LinguisticResult;
  if (params.skipAnalysis && countEthiopicChars(params.text) > 0) {
    linguistic = {
      cleanedInput: params.text.trim(),
      detectedLanguage: "tigrigna",
      tigrignaScript: params.text.trim(),
      transliteration: params.phoneticHint?.trim() || "",
      wordBreakdown: [],
    };
  } else {
    linguistic = await withGeminiRetry("prepareTigrignaText", () =>
      prepareTigrignaText(ai, params.text, params.sourceMode, params.dialect)
    );
  }

  const ttsChunks = chunkText(linguistic.tigrignaScript, CHUNK_LIMIT);
  const chunkBuffers: Buffer[] = [];
  for (let i = 0; i < ttsChunks.length; i++) {
    const chunk = ttsChunks[i];
    const buf = await withGeminiRetry(
      `synthesizeTigrignaWav(${i + 1}/${ttsChunks.length})`,
      () =>
        synthesizeTigrignaWav(
          ai,
          chunk,
          params.voice,
          params.dialect,
          params.modelTier,
          params.customStyle
        )
    );
    chunkBuffers.push(buf);
  }
  const wavBuffer = concatWavBuffers(chunkBuffers);

  const id = crypto.randomUUID();
  const durationSeconds = estimateWavDurationSeconds(wavBuffer);
  storeClip(id, wavBuffer, durationSeconds);

  const elapsedMs = Date.now() - startedAt;

  return {
    id,
    wavBuffer,
    durationSeconds,
    elapsedMs,
    byteLength: wavBuffer.length,
    audioUrl: `/api/tts/audio/${id}.wav`,
    audioBase64: wavBuffer.toString("base64"),
    mimeType: "audio/wav",
    ...linguistic,
  };
}

interface GeminiHealthReport {
  status: "ready" | "unconfigured" | "invalid" | "rate_limited" | "error";
  valid: boolean;
  code: string;
  message: string;
  hint: string;
  checkedAt: string;
}

const HEALTH_CACHE_TTL_MS = 60_000;
let cachedGeminiHealth: { report: GeminiHealthReport; expiresAt: number } | null =
  null;

async function checkGeminiHealth(
  forceRefresh = false
): Promise<GeminiHealthReport> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedGeminiHealth &&
    cachedGeminiHealth.expiresAt > now
  ) {
    return cachedGeminiHealth.report;
  }

  const checkedAt = new Date().toISOString();
  let report: GeminiHealthReport;

  try {
    const ai = getAiClient();
    await ai.models.get({ model: "gemini-4-hydrogen" });
    report = {
      status: "ready",
      valid: true,
      code: "OK",
      message: "Gemini API key verified.",
      hint: "",
      checkedAt,
    };
  } catch (error) {
    const formatted = formatGeminiError(
      error,
      "Unable to verify Gemini API key."
    );
    let status: GeminiHealthReport["status"] = "error";
    if (
      formatted.code === "GEMINI_API_KEY_MISSING" ||
      formatted.code === "GEMINI_API_KEY_PLACEHOLDER"
    ) {
      status = "unconfigured";
    } else if (
      formatted.status === 401 ||
      formatted.status === 403 ||
      formatted.code === "ACCESS_TOKEN_TYPE_UNSUPPORTED" ||
      formatted.code === "API_KEY_INVALID" ||
      formatted.code === "GEMINI_API_KEY_MALFORMED"
    ) {
      status = "invalid";
    } else if (formatted.status === 429) {
      status = "rate_limited";
    }

    report = {
      status,
      valid: false,
      code: formatted.code,
      message: formatted.message,
      hint: formatted.hint,
      checkedAt,
    };
  }

  cachedGeminiHealth = {
    report,
    expiresAt: now + HEALTH_CACHE_TTL_MS,
  };
  return report;
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: "2mb" }));

  app.use("/api", (req: Request, res: Response, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, x-bridge-token"
    );
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get("/api/health", async (req: Request, res: Response) => {
    const forceRefresh =
      req.query.refresh === "1" || req.query.refresh === "true";
    const gemini = await checkGeminiHealth(forceRefresh);
    res.json({
      ok: true,
      service: "zareba-tigrigna-tts",
      bridgeAuthRequired: Boolean(BRIDGE_TOKEN),
      externalUrl:
        process.env.RENDER_EXTERNAL_URL || process.env.APP_URL || "",
      gemini,
    });
  });

  app.get("/api/events", (req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      res.write(": ping\n\n");
    }, 25000);

    req.on("close", () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get("/api/bridge/recent", (_req: Request, res: Response) => {
    res.json({ items: recentBridgeClips });
  });

  app.get("/api/tts/audio/:id.wav", (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    const cached = clipCache.get(id);
    if (!cached) {
      res.status(404).json({ error: "Audio clip not found or expired." });
      return;
    }
    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Length", String(cached.wavBuffer.length));
    res.setHeader(
      "Content-Disposition",
      `inline; filename="zareba-${id.slice(0, 8)}.wav"`
    );
    res.send(cached.wavBuffer);
  });

  app.post("/api/tts/speak", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawText = typeof body.text === "string" ? body.text.trim() : "";
      if (!rawText) {
        res.status(400).json({ error: "Please provide text to synthesize." });
        return;
      }
      if (rawText.length > MAX_TOTAL_CHARS) {
        res.status(400).json({
          error: `Input exceeds ${MAX_TOTAL_CHARS.toLocaleString()} characters. Split longer Claude responses into sections.`,
        });
        return;
      }

      const voice: VoiceName =
        typeof body.voice === "string" && VALID_VOICES.has(body.voice)
          ? (body.voice as VoiceName)
          : "Kore";
      const dialect: DialectKey =
        body.dialect === "tigray" ||
        body.dialect === "broadcast" ||
        body.dialect === "tutor"
          ? body.dialect
          : "asmara";
      const sourceMode: SourceMode =
        body.sourceMode === "tigrigna" || body.sourceMode === "translate"
          ? body.sourceMode
          : "auto";
      const modelTier: ModelTier =
        body.modelTier === "studio" ? "studio" : "lite";
      const customStyle =
        typeof body.customStyle === "string" ? body.customStyle : undefined;
      const skipAnalysis = Boolean(body.skipAnalysis);
      const phoneticHint =
        typeof body.phoneticHint === "string" ? body.phoneticHint : undefined;

      const result = await runPipeline({
        text: rawText,
        sourceMode,
        dialect,
        voice,
        modelTier,
        customStyle,
        skipAnalysis,
        phoneticHint,
      });

      res.json({
        id: result.id,
        audioUrl: result.audioUrl,
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        durationSeconds: result.durationSeconds,
        byteLength: result.byteLength,
        elapsedMs: result.elapsedMs,
        detectedLanguage: result.detectedLanguage,
        cleanedInput: result.cleanedInput,
        tigrignaScript: result.tigrignaScript,
        transliteration: result.transliteration,
        wordBreakdown: result.wordBreakdown,
        voice,
        dialect,
        modelTier,
      });
    } catch (error) {
      const formatted = formatGeminiError(error, "Speech synthesis failed.");
      if (formatted.status === 500) {
        console.error("[/api/tts/speak] error:", error);
      } else {
        console.warn(
          `[/api/tts/speak] ${formatted.status} (${formatted.code}): ${formatted.message}`
        );
      }
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        hint: formatted.hint,
        retryable: formatted.retryable,
      });
    }
  });

  app.post("/api/claude/bridge", async (req: Request, res: Response) => {
    try {
      if (!isAuthorizedBridgeRequest(req)) {
        res.status(401).json({ error: "Unauthorized bridge token." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const extractedText = extractClaudeText(body);

      if (!extractedText) {
        res.status(400).json({
          error:
            "No text content found in payload. Provide 'text', 'message', 'last_assistant_message', or Anthropic 'content' array.",
        });
        return;
      }

      if (extractedText.length > MAX_TOTAL_CHARS) {
        res.status(400).json({
          error: `Payload exceeds ${MAX_TOTAL_CHARS.toLocaleString()} character ceiling.`,
        });
        return;
      }

      const clippedText = extractedText;
      const voice: VoiceName =
        typeof body.voice === "string" && VALID_VOICES.has(body.voice)
          ? (body.voice as VoiceName)
          : "Kore";
      const dialect: DialectKey =
        body.dialect === "tigray" ||
        body.dialect === "broadcast" ||
        body.dialect === "tutor"
          ? body.dialect
          : "asmara";
      const sourceMode: SourceMode =
        body.sourceMode === "tigrigna" || body.sourceMode === "translate"
          ? body.sourceMode
          : "auto";
      const modelTier: ModelTier =
        body.modelTier === "studio" ? "studio" : "lite";
      const source =
        typeof body.source === "string" && body.source.trim()
          ? body.source.trim()
          : "Claude Webhook";

      const result = await runPipeline({
        text: clippedText,
        sourceMode,
        dialect,
        voice,
        modelTier,
      });

      const bridgeEvent: BridgeClipEvent = {
        id: result.id,
        source,
        originalPreview:
          clippedText.length > 240
            ? `${clippedText.slice(0, 240)}...`
            : clippedText,
        tigrignaScript: result.tigrignaScript,
        transliteration: result.transliteration,
        wordBreakdown: result.wordBreakdown,
        voice,
        dialect,
        modelTier,
        audioUrl: result.audioUrl,
        durationSeconds: result.durationSeconds,
        byteLength: result.byteLength,
        elapsedMs: result.elapsedMs,
        createdAt: new Date().toISOString(),
      };

      broadcastBridgeEvent(bridgeEvent);

      res.json({
        ok: true,
        ...bridgeEvent,
      });
    } catch (error) {
      const formatted = formatGeminiError(error, "Claude bridge synthesis failed.");
      if (formatted.status === 500) {
        console.error("[/api/claude/bridge] error:", error);
      } else {
        console.warn(
          `[/api/claude/bridge] ${formatted.status} (${formatted.code}): ${formatted.message}`
        );
      }
      res.status(formatted.status).json({
        error: formatted.message,
        code: formatted.code,
        hint: formatted.hint,
        retryable: formatted.retryable,
      });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== "true" ? { server: httpServer } : false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Zareba Tigrigna TTS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
