import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import type { SynthesizedClip } from "../types/tts";

interface AudioPlayerBarProps {
  clip: SynthesizedClip | null;
  autoPlayTrigger?: number;
}

const SPEED_OPTIONS = [0.85, 1, 1.15, 1.3] as const;
const BAR_COUNT = 56;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function computeIdleEnvelope(clip: SynthesizedClip | null): number[] {
  if (!clip) return new Array(BAR_COUNT).fill(0.18);

  if (clip.audioBase64) {
    try {
      const binary = atob(clip.audioBase64);
      const dataStart = 44;
      const totalSamples = Math.floor((binary.length - dataStart) / 2);
      if (totalSamples > BAR_COUNT) {
        const step = Math.floor(totalSamples / BAR_COUNT);
        const sampleStride = Math.max(1, Math.floor(step / 24));
        const peaks: number[] = [];
        let maxPeak = 0.001;

        for (let i = 0; i < BAR_COUNT; i++) {
          let barMax = 0;
          const startSample = i * step;
          const endSample = Math.min(totalSamples, startSample + step);
          for (let s = startSample; s < endSample; s += sampleStride) {
            const byteIdx = dataStart + s * 2;
            const lo = binary.charCodeAt(byteIdx);
            const hi = binary.charCodeAt(byteIdx + 1);
            let val = (hi << 8) | lo;
            if (val >= 0x8000) val -= 0x10000;
            const norm = Math.abs(val) / 32768;
            if (norm > barMax) barMax = norm;
          }
          peaks.push(barMax);
          if (barMax > maxPeak) maxPeak = barMax;
        }

        return peaks.map((p) => Math.max(0.14, Math.min(1, p / maxPeak)));
      }
    } catch {
      // Fallback to deterministic envelope below
    }
  }

  let hash = 2166136261;
  for (let i = 0; i < clip.id.length; i++) {
    hash ^= clip.id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Array.from({ length: BAR_COUNT }, (_, idx) => {
    const wave =
      0.35 +
      0.28 * Math.sin(idx * 0.42 + (hash % 7)) +
      0.2 * Math.cos(idx * 0.85 + (hash % 13));
    return Math.max(0.16, Math.min(0.95, wave));
  });
}

export function AudioPlayerBar({ clip, autoPlayTrigger }: AudioPlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const freqBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const rafRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [audioError, setAudioError] = useState<string | null>(null);

  const audioSrc = clip
    ? clip.audioBase64
      ? `data:audio/wav;base64,${clip.audioBase64}`
      : clip.audioUrl
    : "";

  const idleEnvelope = useMemo(() => computeIdleEnvelope(clip), [clip]);

  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || typeof window === "undefined") return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;

      if (!analyserRef.current) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.78;
        analyserRef.current = analyser;
        freqBufferRef.current = new Uint8Array(
          new ArrayBuffer(analyser.frequencyBinCount)
        );
      }

      if (!sourceNodeRef.current) {
        const source = ctx.createMediaElementSource(audio);
        source.connect(analyserRef.current);
        analyserRef.current.connect(ctx.destination);
        sourceNodeRef.current = source;
      }

      if (ctx.state === "suspended") {
        void ctx.resume();
      }
    } catch {
      // Keep native <audio> playback functional even if Web Audio capture fails
    }
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(clip?.durationSeconds ?? 0);
    setAudioError(null);

    const audio = audioRef.current;
    if (!audio || !audioSrc) return;

    audio.src = audioSrc;
    audio.playbackRate = playbackRate;
    audio.load();

    if (autoPlayTrigger && autoPlayTrigger > 0) {
      ensureAudioGraph();
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    }
  }, [clip?.id, audioSrc, autoPlayTrigger, ensureAudioGraph]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const effectiveDuration = duration > 0 ? duration : clip?.durationSeconds ?? 0;
  const progressRatio =
    effectiveDuration > 0
      ? Math.max(0, Math.min(1, currentTime / effectiveDuration))
      : 0;

  // Draw real-time Web Audio spectrum + playback progress on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !clip) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const drawFrame = () => {
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) return;

      const dpr = window.devicePixelRatio || 1;
      const cssWidth = canvas.clientWidth;
      const cssHeight = canvas.clientHeight;
      if (cssWidth === 0 || cssHeight === 0) return;

      if (
        canvas.width !== Math.round(cssWidth * dpr) ||
        canvas.height !== Math.round(cssHeight * dpr)
      ) {
        canvas.width = Math.round(cssWidth * dpr);
        canvas.height = Math.round(cssHeight * dpr);
      }

      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx2d.clearRect(0, 0, cssWidth, cssHeight);

      const audio = audioRef.current;
      const liveRatio =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.max(0, Math.min(1, audio.currentTime / audio.duration))
          : progressRatio;

      let freqData: Uint8Array<ArrayBuffer> | null = null;
      if (
        isPlaying &&
        !prefersReducedMotion &&
        analyserRef.current &&
        freqBufferRef.current
      ) {
        analyserRef.current.getByteFrequencyData(freqBufferRef.current);
        freqData = freqBufferRef.current;
      }

      const gap = 3;
      const barWidth = Math.max(2, (cssWidth - gap * (BAR_COUNT - 1)) / BAR_COUNT);
      const centerY = cssHeight / 2;

      for (let i = 0; i < BAR_COUNT; i++) {
        const x = i * (barWidth + gap);
        const baseAmp = idleEnvelope[i] ?? 0.25;

        let amp = baseAmp;
        if (freqData && freqData.length > 0) {
          // Map bar index across usable speech frequency bins (bins 1..44)
          const binIdx = Math.min(
            freqData.length - 1,
            1 + Math.floor((i / BAR_COUNT) * Math.min(44, freqData.length - 1))
          );
          const liveLevel = freqData[binIdx] / 255;
          amp = Math.max(0.14, Math.min(1, baseAmp * 0.35 + liveLevel * 0.85));
        }

        const barHeight = Math.max(4, amp * (cssHeight - 4));
        const y = centerY - barHeight / 2;
        const barProgress = (i + 0.5) / BAR_COUNT;

        if (barProgress <= liveRatio) {
          ctx2d.fillStyle = "#1D4ED8";
        } else if (isPlaying && freqData) {
          ctx2d.fillStyle = "#93C5FD";
        } else {
          ctx2d.fillStyle = "#CBD5E1";
        }

        ctx2d.beginPath();
        ctx2d.roundRect(x, y, barWidth, barHeight, Math.min(2, barWidth / 2));
        ctx2d.fill();
      }

      if (isPlaying && !prefersReducedMotion) {
        rafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    const handleResize = () => drawFrame();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [clip, isPlaying, progressRatio, idleEnvelope]);

  useEffect(() => {
    if (!audioSrc) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
        if (
          (e.code === "Space" || e.key === " ") &&
          (tag === "BUTTON" ||
            tag === "A" ||
            target.getAttribute("role") === "button" ||
            target.getAttribute("role") === "switch" ||
            target.getAttribute("role") === "tab")
        ) {
          return;
        }
      }

      const audio = audioRef.current;
      if (!audio) return;

      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        setAudioError(null);
        if (audio.paused) {
          ensureAudioGraph();
          audio
            .play()
            .then(() => setIsPlaying(true))
            .catch((err) => {
              setAudioError(
                err instanceof Error ? err.message : "Unable to play audio clip."
              );
              setIsPlaying(false);
            });
        } else {
          audio.pause();
          setIsPlaying(false);
        }
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const total =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : clip?.durationSeconds ?? 0;
        const delta = e.key === "ArrowLeft" ? -5 : 5;
        const nextTime = Math.max(0, Math.min(total || 0, audio.currentTime + delta));
        audio.currentTime = nextTime;
        setCurrentTime(nextTime);
        return;
      }

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        setAudioError(null);
        ensureAudioGraph();
        audio.currentTime = 0;
        setCurrentTime(0);
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [audioSrc, clip?.durationSeconds, ensureAudioGraph]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    setAudioError(null);

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      ensureAudioGraph();
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch((err) => {
          setAudioError(
            err instanceof Error ? err.message : "Unable to play audio clip."
          );
          setIsPlaying(false);
        });
    }
  };

  const replayFromStart = () => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    setAudioError(null);
    ensureAudioGraph();
    audio.currentTime = 0;
    setCurrentTime(0);
    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (audioRef.current) {
      audioRef.current.currentTime = next;
    }
  };

  const handleDownload = () => {
    if (!clip || !audioSrc) return;
    const link = document.createElement("a");
    link.href = audioSrc;
    link.download = `zareba-tigrigna-${clip.id.slice(0, 8)}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
      <audio
        ref={audioRef}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={() => {
          if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
        }}
        onLoadedMetadata={() => {
          if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
            setDuration(audioRef.current.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(effectiveDuration);
        }}
        onError={() => {
          setIsPlaying(false);
          setAudioError("Audio buffer could not be decoded.");
        }}
      />

      {!clip ? (
        <div className="flex items-center justify-between gap-4 py-1 text-sm text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-slate-100 text-slate-400">
              <Volume2 className="w-4 h-4" />
            </span>
            <span>
              No active Tigrigna audio buffer. Synthesize text or trigger a Claude
              bridge payload to begin playback.
            </span>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-400 whitespace-nowrap shrink-0">
            24 kHz WAV
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause Tigrigna audio" : "Play Tigrigna audio"}
                aria-keyshortcuts="Space"
                title={isPlaying ? "Pause (Space)" : "Play (Space)"}
                className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 shrink-0 cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={replayFromStart}
                aria-label="Replay from start"
                aria-keyshortcuts="r"
                title="Replay from start (R)"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <div className="min-w-0">
                <p className="font-ethiopic text-sm font-medium text-slate-900 truncate">
                  {clip.tigrignaScript}
                </p>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{clip.sourceLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{clip.voice}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatBytes(clip.byteLength)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {(clip.elapsedMs / 1000).toFixed(2)}s gen
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg"
                role="group"
                aria-label="Playback speed"
              >
                {SPEED_OPTIONS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={`px-2 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      playbackRate === rate
                        ? "bg-white text-slate-900 shadow-xs font-medium"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download WAV</span>
              </button>
            </div>
          </div>

          {/* Interactive Real-Time Waveform & Seek Scrubbing */}
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs tabular-nums text-slate-500 w-10 shrink-0">
              {formatTime(currentTime)}
            </span>
            <div className="relative flex-1 h-9 flex items-center">
              <canvas
                ref={canvasRef}
                aria-hidden="true"
                className="w-full h-full block pointer-events-none"
              />
              <input
                type="range"
                min={0}
                max={effectiveDuration || 1}
                step={0.05}
                value={currentTime}
                onChange={handleSeek}
                aria-label="Seek audio position"
                aria-keyshortcuts="ArrowLeft ArrowRight"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500 w-10 text-right shrink-0">
              {formatTime(effectiveDuration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
            <span>Shortcuts: Space play/pause · Left/Right skip 5s · R replay</span>
          </div>

          {audioError && (
            <p className="text-xs text-red-600" role="alert">
              {audioError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
