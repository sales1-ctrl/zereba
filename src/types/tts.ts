export type VoiceName = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
export type DialectKey = "asmara" | "tigray" | "broadcast" | "tutor";
export type SourceMode = "auto" | "tigrigna" | "translate";
export type ModelTier = "lite" | "studio";
export type WorkspaceTab = "studio" | "bridge" | "fidel" | "library";

export interface WordBreakdownItem {
  fidel: string;
  phonetic: string;
  gloss: string;
}

export interface SynthesizedClip {
  id: string;
  sourceLabel: string;
  rawInput: string;
  detectedLanguage: "tigrigna" | "english" | "mixed";
  tigrignaScript: string;
  transliteration: string;
  wordBreakdown: WordBreakdownItem[];
  voice: VoiceName;
  dialect: DialectKey;
  modelTier: ModelTier;
  audioUrl: string;
  audioBase64?: string;
  durationSeconds: number;
  byteLength: number;
  elapsedMs: number;
  createdAt: string;
}

export interface BridgeClipEvent {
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

export interface VoiceOption {
  id: VoiceName;
  label: string;
  timbre: string;
  bestFor: string;
}

export interface DialectOption {
  id: DialectKey;
  label: string;
  regionNote: string;
}
