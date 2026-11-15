import { useState } from "react";
import { Loader2, Volume2 } from "lucide-react";
import {
  COMMON_CLAUDE_PHRASES,
  TIGRIGNA_FIDEL_MATRIX,
  VOWEL_ORDERS,
} from "../data/presets";
import type {
  DialectKey,
  ModelTier,
  SynthesizedClip,
  VoiceName,
} from "../types/tts";

interface FidelReferenceViewProps {
  voice: VoiceName;
  dialect: DialectKey;
  modelTier: ModelTier;
  onSynthesized: (clip: SynthesizedClip) => void;
}

export function FidelReferenceView({
  voice,
  dialect,
  modelTier,
  onSynthesized,
}: FidelReferenceViewProps) {
  const [speakingSymbol, setSpeakingSymbol] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const speakDirect = async (
    text: string,
    phoneticHint: string,
    label: string
  ) => {
    setSpeakingSymbol(text);
    setError(null);

    try {
      const response = await fetch("/api/tts/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          sourceMode: "tigrigna",
          dialect,
          voice,
          modelTier,
          skipAnalysis: true,
          phoneticHint,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        const parts = [data.error || "Failed to speak symbol."];
        if (data.hint) parts.push(data.hint);
        if (data.code) parts.push(`[${data.code}]`);
        throw new Error(parts.join(" "));
      }

      onSynthesized({
        id: data.id,
        sourceLabel: label,
        rawInput: text,
        detectedLanguage: "tigrigna",
        tigrignaScript: data.tigrignaScript,
        transliteration: phoneticHint,
        wordBreakdown: [],
        voice: data.voice,
        dialect: data.dialect,
        modelTier: data.modelTier,
        audioUrl: data.audioUrl,
        audioBase64: data.audioBase64,
        durationSeconds: data.durationSeconds,
        byteLength: data.byteLength,
        elapsedMs: data.elapsedMs,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to synthesize Tigrigna sound."
      );
    } finally {
      setSpeakingSymbol(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Common Claude Conversational Phrases */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Conversational Tigrigna Phrase Pad
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Click any phrase to test pronunciation with your active voice ({voice} ·{" "}
            {dialect}).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4">
          {COMMON_CLAUDE_PHRASES.map((phrase) => {
            const active = speakingSymbol === phrase.fidel;
            return (
              <button
                key={phrase.fidel}
                type="button"
                disabled={speakingSymbol !== null}
                onClick={() =>
                  speakDirect(phrase.fidel, phrase.phonetic, "Phrase Pad")
                }
                className="flex items-center justify-between gap-3 text-left p-3.5 rounded-lg border border-slate-200 bg-white hover:border-blue-600 hover:bg-blue-50/40 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="font-ethiopic text-base font-semibold text-slate-900">
                    {phrase.fidel}
                  </p>
                  <p className="font-mono text-xs text-slate-500 mt-0.5">
                    {phrase.phonetic}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">{phrase.gloss}</p>
                </div>
                <span className="text-slate-400 shrink-0">
                  {active ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 7-Order Fidel Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Tigrigna Ge&apos;ez Fidel Vowel Matrix
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Key Tigrigna consonants—including pharyngeals (ሐ, ዐ), spirantized ኸ,
            and ejectives (ቀ, ጠ, ጨ, ጸ)—across all 7 vowel orders. Click any cell
            to hear it spoken.
          </p>
        </div>

        <div className="overflow-x-auto mt-4 border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">Consonant</th>
                {VOWEL_ORDERS.map((vo) => (
                  <th key={vo.order} className="py-3 px-2 text-center whitespace-nowrap">
                    <div className="font-ethiopic text-slate-800">{vo.order}</div>
                    <div className="font-mono text-[11px] font-normal text-slate-500 mt-0.5">
                      -{vo.vowel} ({vo.example})
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {TIGRIGNA_FIDEL_MATRIX.map((row) => (
                <tr key={row.consonant} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      <span className="font-ethiopic text-lg font-semibold text-slate-900">
                        {row.consonant}
                      </span>
                      <div>
                        <span className="font-mono text-xs text-slate-700">
                          /{row.latinBase}/
                        </span>
                        <p className="text-xs text-slate-500">{row.feature}</p>
                      </div>
                    </div>
                  </td>
                  {row.forms.map((glyph, idx) => {
                    const phonetic = row.phonetics[idx];
                    const isSpeaking = speakingSymbol === glyph;
                    return (
                      <td key={glyph} className="p-1.5 text-center">
                        <button
                          type="button"
                          disabled={speakingSymbol !== null}
                          onClick={() =>
                            speakDirect(glyph, phonetic, `Fidel · ${phonetic}`)
                          }
                          className={`w-full min-w-[54px] py-2 px-1.5 rounded-md border transition-colors cursor-pointer ${
                            isSpeaking
                              ? "border-blue-700 bg-blue-50 text-blue-800"
                              : "border-transparent hover:border-slate-200 hover:bg-slate-100 text-slate-900"
                          }`}
                        >
                          <div className="font-ethiopic text-lg leading-none">
                            {glyph}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 mt-1">
                            {phonetic}
                          </div>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
