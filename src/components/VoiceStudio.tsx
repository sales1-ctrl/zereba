import { useState } from "react";
import { Check, Copy, Loader2, Play, Sparkles, Volume2 } from "lucide-react";
import { DIALECT_OPTIONS, PROMPT_PRESETS, VOICE_OPTIONS } from "../data/presets";
import type {
  DialectKey,
  ModelTier,
  SourceMode,
  SynthesizedClip,
  VoiceName,
} from "../types/tts";

interface VoiceStudioProps {
  voice: VoiceName;
  onVoiceChange: (v: VoiceName) => void;
  dialect: DialectKey;
  onDialectChange: (d: DialectKey) => void;
  modelTier: ModelTier;
  onModelTierChange: (m: ModelTier) => void;
  autoPlay: boolean;
  onAutoPlayChange: (v: boolean) => void;
  activeClip: SynthesizedClip | null;
  onSynthesized: (clip: SynthesizedClip) => void;
}

export function VoiceStudio({
  voice,
  onVoiceChange,
  dialect,
  onDialectChange,
  modelTier,
  onModelTierChange,
  autoPlay,
  onAutoPlayChange,
  activeClip,
  onSynthesized,
}: VoiceStudioProps) {
  const [inputText, setInputText] = useState<string>(PROMPT_PRESETS[0].text);
  const [sourceMode, setSourceMode] = useState<SourceMode>("auto");
  const [customStyle, setCustomStyle] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<"geez" | "phonetic" | null>(null);

  const handleSynthesize = async () => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setError("Enter Tigrigna text or paste a Claude response first.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/tts/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          sourceMode,
          dialect,
          voice,
          modelTier,
          customStyle: customStyle.trim() || undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        const parts = [data.error || "Synthesis request failed."];
        if (data.hint) parts.push(data.hint);
        if (data.code) parts.push(`[${data.code}]`);
        throw new Error(parts.join(" "));
      }

      const clip: SynthesizedClip = {
        id: data.id,
        sourceLabel:
          data.detectedLanguage === "english"
            ? "Claude English → Tigrigna"
            : data.detectedLanguage === "mixed"
              ? "Mixed → Tigrigna"
              : "Tigrigna Ge'ez",
        rawInput: trimmed,
        detectedLanguage: data.detectedLanguage,
        tigrignaScript: data.tigrignaScript,
        transliteration: data.transliteration,
        wordBreakdown: data.wordBreakdown || [],
        voice: data.voice,
        dialect: data.dialect,
        modelTier: data.modelTier,
        audioUrl: data.audioUrl,
        audioBase64: data.audioBase64,
        durationSeconds: data.durationSeconds,
        byteLength: data.byteLength,
        elapsedMs: data.elapsedMs,
        createdAt: new Date().toISOString(),
      };

      onSynthesized(clip);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to synthesize Tigrigna speech."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = async (value: string, field: "geez" | "phonetic") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Synthesis & Output Inspector Column */}
      <div className="xl:col-span-8 flex flex-col gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Claude Output & Tigrigna Input
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Paste a Claude response in English or Tigrigna Ge&apos;ez to normalize,
                translate if needed, and synthesize speech.
              </p>
            </div>

            <div
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
              role="group"
              aria-label="Input handling mode"
            >
              {(
                [
                  { id: "auto", label: "Auto Detect" },
                  { id: "tigrigna", label: "Speak Tigrigna" },
                  { id: "translate", label: "Translate English" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sourceMode === tab.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Preset Quick-Load Bar */}
          <div className="flex flex-wrap items-center gap-2 pt-4 pb-3">
            <span className="text-xs font-medium text-slate-500 mr-1">
              Samples:
            </span>
            {PROMPT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setInputText(preset.text);
                  setSourceMode(preset.mode);
                  setError(null);
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="mt-1">
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              rows={6}
              maxLength={20000}
              placeholder="Paste Claude's Markdown reply or write Tigrigna (e.g., ሰላም ከመይ ኣለኻ)..."
              aria-label="Tigrigna or Claude text input"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-sm text-slate-900 font-ethiopic placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4">
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="font-mono tabular-nums">
                {inputText.length} / 20000 chars
              </span>
              <span aria-hidden="true">·</span>
              <span>Markdown & code blocks cleaned automatically</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setInputText("")}
                disabled={!inputText || isLoading}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleSynthesize}
                disabled={isLoading || !inputText.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Synthesizing Tigrigna...</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>Synthesize Speech</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}
        </section>

        {/* Linguistic & Phonetic Inspector */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Ge&apos;ez Script & Phonetic Reading
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Spoken Tigrigna text sent to the synthesizer with Latin reading guide.
              </p>
            </div>
            {activeClip && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>Detected: {activeClip.detectedLanguage}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {activeClip.durationSeconds}s audio
                </span>
              </div>
            )}
          </div>

          {!activeClip ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Synthesize any Tigrigna or English Claude snippet above to inspect its
              spoken Ge&apos;ez output, transliteration, and word gloss.
            </div>
          ) : (
            <div className="flex flex-col gap-6 pt-5">
              {/* Spoken Tigrigna Ge'ez */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-slate-500">
                    Spoken Tigrigna (ግዕዝ)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(activeClip.tigrignaScript, "geez")}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedField === "geez" ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Ge&apos;ez</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="font-ethiopic text-lg text-slate-900 leading-relaxed bg-slate-50 rounded-lg px-4 py-3.5">
                  {activeClip.tigrignaScript}
                </p>
              </div>

              {/* Phonetic Transliteration */}
              {activeClip.transliteration && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-medium text-slate-500">
                      Phonetic Transliteration
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(activeClip.transliteration, "phonetic")
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedField === "phonetic" ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Phonetic</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed font-mono bg-slate-50 rounded-lg px-4 py-3">
                    {activeClip.transliteration}
                  </p>
                </div>
              )}

              {/* Word-by-word Breakdown Table */}
              {activeClip.wordBreakdown.length > 0 && (
                <div>
                  <h3 className="text-xs font-medium text-slate-500 mb-2">
                    Key Phrase Breakdown
                  </h3>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-3">Fidel</th>
                          <th className="py-2.5 px-3">Phonetic</th>
                          <th className="py-2.5 px-3">Meaning</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeClip.wordBreakdown.map((item, idx) => (
                          <tr
                            key={`${item.fidel}-${idx}`}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            <td className="py-2 px-3 font-ethiopic font-medium text-slate-900 whitespace-nowrap">
                              {item.fidel}
                            </td>
                            <td className="py-2 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {item.phonetic}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {item.gloss}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Right Configuration Rail */}
      <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-6">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Voice & Dialect Profile
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Applied to studio synthesis and incoming Claude webhook calls.
          </p>
        </div>

        {/* Voice Persona Selection */}
        <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-medium text-slate-600">
            Speaker Voice
          </span>
          <div className="flex flex-col divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {VOICE_OPTIONS.map((opt) => {
              const selected = voice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onVoiceChange(opt.id)}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    selected
                      ? "bg-blue-50/80 text-slate-900"
                      : "bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <span>{opt.label}</span>
                      <span className="text-xs font-normal text-slate-500">
                        · {opt.timbre}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {opt.bestFor}
                    </p>
                  </div>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      selected
                        ? "border-blue-700 bg-blue-700"
                        : "border-slate-300 bg-white"
                    }`}
                  >
                    {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dialect & Cadence */}
        <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
          <label
            htmlFor="dialect-select"
            className="text-xs font-medium text-slate-600"
          >
            Tigrigna Cadence & Register
          </label>
          <select
            id="dialect-select"
            value={dialect}
            onChange={(e) => onDialectChange(e.target.value as DialectKey)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          >
            {DIALECT_OPTIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label} — {d.regionNote}
              </option>
            ))}
          </select>
        </div>

        {/* Engine Tier */}
        <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-medium text-slate-600">
            Synthesis Engine
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onModelTierChange("lite")}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                modelTier === "lite"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Flash Lite (Fast)
            </button>
            <button
              type="button"
              onClick={() => onModelTierChange("studio")}
              className={`inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                modelTier === "studio"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Studio Expressive</span>
            </button>
          </div>
          <p className="text-xs text-slate-500">
            {modelTier === "lite"
              ? "Low-latency synthesis for live Claude turns and CLI hooks."
              : "Rich prosody and custom tone direction for long-form reading."}
          </p>
        </div>

        {/* Optional Tone Direction */}
        <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
          <label
            htmlFor="custom-style"
            className="text-xs font-medium text-slate-600"
          >
            Optional Delivery Direction
          </label>
          <input
            id="custom-style"
            type="text"
            value={customStyle}
            onChange={(e) => setCustomStyle(e.target.value)}
            placeholder="e.g., Calm, reassuring, slight pause between steps"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        {/* Auto-Play Toggle */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Auto-play synthesized clips
            </p>
            <p className="text-xs text-slate-500">
              Play audio automatically when generation finishes
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoPlay}
            onClick={() => onAutoPlayChange(!autoPlay)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
              autoPlay ? "bg-blue-700" : "bg-slate-200"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                autoPlay ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={handleSynthesize}
          disabled={isLoading || !inputText.trim()}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Play className="w-4 h-4" />
          <span>Test Current Voice Profile</span>
        </button>
      </aside>
    </div>
  );
}
