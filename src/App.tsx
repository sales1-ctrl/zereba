import { useCallback, useEffect, useState } from "react";
import {
  AudioWaveform,
  BookOpen,
  History,
  Menu,
  RefreshCw,
  Webhook,
  X,
} from "lucide-react";
import { AudioPlayerBar } from "./components/AudioPlayerBar";
import { ClaudeBridgeView } from "./components/ClaudeBridgeView";
import { ClipLibraryView } from "./components/ClipLibraryView";
import { FidelReferenceView } from "./components/FidelReferenceView";
import { VoiceStudio } from "./components/VoiceStudio";
import type {
  BridgeClipEvent,
  DialectKey,
  ModelTier,
  SynthesizedClip,
  VoiceName,
  WorkspaceTab,
} from "./types/tts";

const NAV_ITEMS: {
  id: WorkspaceTab;
  label: string;
  icon: typeof AudioWaveform;
}[] = [
  { id: "studio", label: "Voice Studio", icon: AudioWaveform },
  { id: "bridge", label: "Claude Bridge", icon: Webhook },
  { id: "fidel", label: "Fidel & Prosody", icon: BookOpen },
  { id: "library", label: "Clip Library", icon: History },
];

const TAB_TITLES: Record<WorkspaceTab, string> = {
  studio: "Voice Studio",
  bridge: "Claude Bridge",
  fidel: "Fidel & Prosody",
  library: "Clip Library",
};

function bridgeToClip(item: BridgeClipEvent): SynthesizedClip {
  return {
    id: item.id,
    sourceLabel: item.source,
    rawInput: item.originalPreview,
    detectedLanguage: "mixed",
    tigrignaScript: item.tigrignaScript,
    transliteration: item.transliteration,
    wordBreakdown: item.wordBreakdown,
    voice: item.voice,
    dialect: item.dialect,
    modelTier: item.modelTier,
    audioUrl: item.audioUrl,
    durationSeconds: item.durationSeconds,
    byteLength: item.byteLength,
    elapsedMs: item.elapsedMs,
    createdAt: item.createdAt,
  };
}

type GeminiStatusKind =
  | "checking"
  | "ready"
  | "unconfigured"
  | "invalid"
  | "rate_limited"
  | "error";

interface GeminiHealthState {
  status: GeminiStatusKind;
  code: string;
  message: string;
  hint: string;
}

const GEMINI_STATUS_DISPLAY: Record<
  GeminiStatusKind,
  { label: string; className: string }
> = {
  checking: { label: "Checking...", className: "text-slate-500" },
  ready: { label: "Valid", className: "text-emerald-700" },
  unconfigured: { label: "Not Set", className: "text-amber-700" },
  invalid: { label: "Invalid Key", className: "text-red-700" },
  rate_limited: { label: "Rate Limited", className: "text-amber-700" },
  error: { label: "Unavailable", className: "text-red-700" },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("studio");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [voice, setVoice] = useState<VoiceName>("Kore");
  const [dialect, setDialect] = useState<DialectKey>("asmara");
  const [modelTier, setModelTier] = useState<ModelTier>("lite");
  const [autoPlay, setAutoPlay] = useState<boolean>(true);

  const [clips, setClips] = useState<SynthesizedClip[]>([]);
  const [bridgeClips, setBridgeClips] = useState<BridgeClipEvent[]>([]);
  const [activeClip, setActiveClip] = useState<SynthesizedClip | null>(null);
  const [autoPlayCounter, setAutoPlayCounter] = useState<number>(0);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [geminiHealth, setGeminiHealth] = useState<GeminiHealthState>({
    status: "checking",
    code: "",
    message: "Checking Gemini API key...",
    hint: "",
  });
  const [isCheckingHealth, setIsCheckingHealth] = useState<boolean>(false);

  const fetchGeminiHealth = useCallback(async (forceRefresh = false) => {
    setIsCheckingHealth(true);
    try {
      const url = forceRefresh ? "/api/health?refresh=1" : "/api/health";
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Health endpoint returned ${res.status}`);
      }
      const data = await res.json();
      const g = data?.gemini;
      if (g && typeof g.status === "string") {
        setGeminiHealth({
          status: g.status as GeminiStatusKind,
          code: g.code || "",
          message: g.message || "",
          hint: g.hint || "",
        });
      } else {
        setGeminiHealth({
          status: "error",
          code: "HEALTH_UNKNOWN",
          message: "Health check returned no Gemini status.",
          hint: "",
        });
      }
    } catch {
      setGeminiHealth({
        status: "error",
        code: "HEALTH_UNREACHABLE",
        message: "Unable to reach /api/health.",
        hint: "Ensure the backend server is running.",
      });
    } finally {
      setIsCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void fetchGeminiHealth(false);
  }, [fetchGeminiHealth]);

  useEffect(() => {
    let active = true;

    fetch("/api/bridge/recent")
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data) => {
        if (active && Array.isArray(data.items)) {
          setBridgeClips(data.items);
        }
      })
      .catch(() => {
        // Ignore initial fetch failure
      });

    const source = new EventSource("/api/events");

    source.addEventListener("connected", () => {
      if (active) setSseConnected(true);
    });

    source.addEventListener("bridge_clip", (event) => {
      if (!active) return;
      try {
        const parsed = JSON.parse(event.data) as BridgeClipEvent;
        setBridgeClips((prev) => [parsed, ...prev.filter((p) => p.id !== parsed.id)]);
        const clip = bridgeToClip(parsed);
        setClips((prev) => [clip, ...prev.filter((c) => c.id !== clip.id)]);
        setActiveClip(clip);
        setAutoPlayCounter((n) => (autoPlay ? n + 1 : n));
      } catch {
        // Ignore malformed event
      }
    });

    source.onerror = () => {
      if (active) setSseConnected(false);
    };

    return () => {
      active = false;
      source.close();
    };
  }, [autoPlay]);

  const handleSynthesized = (clip: SynthesizedClip) => {
    setClips((prev) => [clip, ...prev.filter((c) => c.id !== clip.id)]);
    setActiveClip(clip);
    if (autoPlay) {
      setAutoPlayCounter((n) => n + 1);
    }
  };

  const handlePlayExistingClip = (clip: SynthesizedClip) => {
    setActiveClip(clip);
    setAutoPlayCounter((n) => n + 1);
  };

  const handleDeleteClip = (id: string) => {
    setClips((prev) => prev.filter((c) => c.id !== id));
    if (activeClip?.id === id) {
      setActiveClip(null);
    }
  };

  const handleClearAll = () => {
    setClips([]);
    setActiveClip(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-200 bg-white">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <a
            href="/"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Zareba
          </a>
        </div>

        <nav className="flex-1 px-3 py-5 flex flex-col gap-1" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === "library" && clips.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {clips.length}
                  </span>
                )}
                {item.id === "bridge" && bridgeClips.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {bridgeClips.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-5 border-t border-slate-200 flex flex-col gap-2 text-xs text-slate-500">
          <div className="flex items-center justify-between gap-2">
            <span>Speaker</span>
            <span className="font-medium text-slate-800">{voice}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Register</span>
            <span className="font-medium text-slate-800 capitalize">{dialect}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Bridge Stream</span>
            <span
              className={`font-medium ${
                sseConnected ? "text-emerald-700" : "text-slate-600"
              }`}
            >
              {sseConnected ? "Connected" : "Idle"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Gemini Status</span>
            <span className="inline-flex items-center gap-1.5">
              <span
                title={geminiHealth.hint || geminiHealth.message}
                className={`font-medium ${GEMINI_STATUS_DISPLAY[geminiHealth.status].className}`}
              >
                {GEMINI_STATUS_DISPLAY[geminiHealth.status].label}
              </span>
              <button
                type="button"
                onClick={() => void fetchGeminiHealth(true)}
                disabled={isCheckingHealth}
                aria-label="Refresh Gemini API key status"
                title="Recheck Gemini API key"
                className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isCheckingHealth ? "animate-spin" : ""}`}
                />
              </button>
            </span>
          </div>
          {geminiHealth.status !== "ready" &&
            geminiHealth.status !== "checking" && (
              <p className="text-[11px] leading-snug text-slate-500 pt-1">
                {geminiHealth.hint || geminiHealth.message}
              </p>
            )}
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                Zareba
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      isActive
                        ? "bg-slate-100 text-slate-900"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-5 border-t border-slate-200 flex flex-col gap-2 text-xs text-slate-500">
              <div className="flex items-center justify-between gap-2">
                <span>Bridge Stream</span>
                <span
                  className={`font-medium ${
                    sseConnected ? "text-emerald-700" : "text-slate-600"
                  }`}
                >
                  {sseConnected ? "Connected" : "Idle"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Gemini Status</span>
                <span
                  title={geminiHealth.hint || geminiHealth.message}
                  className={`font-medium ${GEMINI_STATUS_DISPLAY[geminiHealth.status].className}`}
                >
                  {GEMINI_STATUS_DISPLAY[geminiHealth.status].label}
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-8 bg-white border-b border-slate-200 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 whitespace-nowrap hidden sm:inline">
                Tigrigna TTS Layer
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== "bridge" ? (
              <button
                type="button"
                onClick={() => setActiveTab("bridge")}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Connect Claude
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab("studio")}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Studio
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1360px] w-full mx-auto flex flex-col gap-6">
          <AudioPlayerBar clip={activeClip} autoPlayTrigger={autoPlayCounter} />

          {activeTab === "studio" && (
            <VoiceStudio
              voice={voice}
              onVoiceChange={setVoice}
              dialect={dialect}
              onDialectChange={setDialect}
              modelTier={modelTier}
              onModelTierChange={setModelTier}
              autoPlay={autoPlay}
              onAutoPlayChange={setAutoPlay}
              activeClip={activeClip}
              onSynthesized={handleSynthesized}
            />
          )}

          {activeTab === "bridge" && (
            <ClaudeBridgeView
              bridgeClips={bridgeClips}
              sseConnected={sseConnected}
              voice={voice}
              dialect={dialect}
              modelTier={modelTier}
              onPlayClip={handlePlayExistingClip}
            />
          )}

          {activeTab === "fidel" && (
            <FidelReferenceView
              voice={voice}
              dialect={dialect}
              modelTier={modelTier}
              onSynthesized={handleSynthesized}
            />
          )}

          {activeTab === "library" && (
            <ClipLibraryView
              clips={clips}
              activeClipId={activeClip?.id ?? null}
              onPlayClip={handlePlayExistingClip}
              onDeleteClip={handleDeleteClip}
              onClearAll={handleClearAll}
              onGoToStudio={() => setActiveTab("studio")}
            />
          )}
        </main>
      </div>
    </div>
  );
}
