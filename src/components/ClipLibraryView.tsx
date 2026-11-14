import { useMemo, useState } from "react";
import { Download, Play, Search, Trash2 } from "lucide-react";
import type { SynthesizedClip } from "../types/tts";

interface ClipLibraryViewProps {
  clips: SynthesizedClip[];
  activeClipId: string | null;
  onPlayClip: (clip: SynthesizedClip) => void;
  onDeleteClip: (id: string) => void;
  onClearAll: () => void;
  onGoToStudio: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 KB";
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(2)} MB`;
}

export function ClipLibraryView({
  clips,
  activeClipId,
  onPlayClip,
  onDeleteClip,
  onClearAll,
  onGoToStudio,
}: ClipLibraryViewProps) {
  const [query, setQuery] = useState("");
  const [voiceFilter, setVoiceFilter] = useState<string>("all");

  const filteredClips = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clips.filter((clip) => {
      if (voiceFilter !== "all" && clip.voice !== voiceFilter) return false;
      if (!q) return true;
      return (
        clip.tigrignaScript.toLowerCase().includes(q) ||
        clip.transliteration.toLowerCase().includes(q) ||
        clip.rawInput.toLowerCase().includes(q) ||
        clip.sourceLabel.toLowerCase().includes(q)
      );
    });
  }, [clips, query, voiceFilter]);

  const handleDownload = (clip: SynthesizedClip) => {
    const src = clip.audioBase64
      ? `data:audio/wav;base64,${clip.audioBase64}`
      : clip.audioUrl;
    const link = document.createElement("a");
    link.href = src;
    link.download = `zareba-tigrigna-${clip.id.slice(0, 8)}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Synthesized Clip Library
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            All Tigrigna speech clips generated in this session from Studio or
            Claude webhooks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Fidel or phonetic..."
              aria-label="Search clips"
              className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 w-56"
            />
          </div>

          <select
            value={voiceFilter}
            onChange={(e) => setVoiceFilter(e.target.value)}
            aria-label="Filter by speaker voice"
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All voices</option>
            <option value="Kore">Kore</option>
            <option value="Puck">Puck</option>
            <option value="Charon">Charon</option>
            <option value="Fenrir">Fenrir</option>
            <option value="Zephyr">Zephyr</option>
          </select>

          {clips.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 border border-slate-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear Session
            </button>
          )}
        </div>
      </div>

      {clips.length === 0 ? (
        <div className="py-14 text-center">
          <p className="text-sm font-medium text-slate-700">
            No synthesized clips yet
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Generate your first Tigrigna voice clip in the studio or via the
            Claude webhook.
          </p>
          <button
            type="button"
            onClick={onGoToStudio}
            className="mt-4 inline-flex items-center px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
          >
            Open Voice Studio
          </button>
        </div>
      ) : filteredClips.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500">
          No clips match your current search filter.
        </div>
      ) : (
        <div className="overflow-x-auto mt-4 border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-3">Tigrigna Script & Phonetics</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Source</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Voice / Dialect</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Duration</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Size</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClips.map((clip) => {
                const isActive = clip.id === activeClipId;
                return (
                  <tr
                    key={clip.id}
                    className={`transition-colors ${
                      isActive ? "bg-blue-50/50" : "hover:bg-slate-50/70"
                    }`}
                  >
                    <td className="py-2.5 px-3 max-w-md">
                      <p className="font-ethiopic font-medium text-slate-900 truncate">
                        {clip.tigrignaScript}
                      </p>
                      {clip.transliteration && (
                        <p className="font-mono text-xs text-slate-500 truncate mt-0.5">
                          {clip.transliteration}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {clip.sourceLabel}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {clip.voice} · {clip.dialect}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {clip.durationSeconds}s
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatBytes(clip.byteLength)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onPlayClip(clip)}
                          aria-label="Play clip"
                          className="p-1.5 rounded-md text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          <Play className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(clip)}
                          aria-label="Download WAV"
                          className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteClip(clip.id)}
                          aria-label="Delete clip"
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
