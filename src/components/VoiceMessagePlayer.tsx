import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play } from "lucide-react";
import type { FileItem } from "../lib/api";

interface VoiceMessagePlayerProps {
  file: FileItem;
  isSelf?: boolean;
}

const SPEEDS = [1, 1.5, 2] as const;

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export const VoiceMessagePlayer: React.FC<VoiceMessagePlayerProps> = ({
  file,
  isSelf = false,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const durationProbedRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [endedFull, setEndedFull] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(0);

  const src = `/api/files/${file.id}/content`;
  const speed = SPEEDS[speedIndex];

  // Deterministic waveform bar heights seeded by file.id (clean Messenger/Telegram look)
  const bars = useMemo(() => {
    const count = 28;
    const out: number[] = [];
    let hash = 2166136261;
    for (let i = 0; i < file.id.length; i++) {
      hash ^= file.id.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let i = 0; i < count; i++) {
      hash ^= i * 2654435761;
      hash = Math.imul(hash, 1597334677);
      const norm = Math.abs(hash % 100) / 100;
      const envelope = Math.sin((i / (count - 1)) * Math.PI) * 0.5 + 0.5;
      out.push(Math.round(24 + norm * 62 * envelope));
    }
    return out;
  }, [file.id]);

  // Decode exact duration for MediaRecorder .webm files (which often report duration = Infinity)
  async function resolveDurationFallback() {
    if (durationProbedRef.current) return;
    durationProbedRef.current = true;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const res = await fetch(src, { credentials: "include" });
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(buf.slice(0));
        if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
          setDuration(decoded.duration);
        }
      } finally {
        ctx.close().catch(() => {});
      }
    } catch {
      // ignore if browser cannot decode header
    }
  }

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = speed;
  }, [speed]);

  // 60 FPS smooth playhead animation while audio is playing
  useEffect(() => {
    if (!playing) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const el = audioRef.current;
      if (el) {
        setCurrentTime(el.currentTime);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [playing]);

  function togglePlay(e: React.MouseEvent) {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      if (endedFull) {
        el.currentTime = 0;
        setCurrentTime(0);
        setEndedFull(false);
      }
      if (duration <= 0) {
        void resolveDurationFallback();
      }
      el.play().catch(() => {});
    }
  }

  function handleSeekBar(e: React.MouseEvent<HTMLDivElement>) {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
    setEndedFull(false);
  }

  function cycleSpeed(e: React.MouseEvent) {
    e.stopPropagation();
    setSpeedIndex((i) => (i + 1) % SPEEDS.length);
  }

  const progressRatio = endedFull
    ? 1
    : duration > 0
      ? Math.min(Math.max(currentTime / duration, 0), 1)
      : 0;
  const progressPct = progressRatio * 100;

  // All colors derive from contrast-paired semantic CSS variables so every
  // interface (Messenger/Telegram/WhatsApp/Instagram/Discord) & theme stays crisp
  // in BOTH Light and Dark modes.
  const barActiveColor = isSelf ? "var(--bubble-self-bar-active)" : "var(--accent)";
  const barInactiveColor = isSelf
    ? "var(--bubble-self-bar-inactive)"
    : "rgba(100, 116, 139, 0.34)";
  const mutedTextColor = isSelf ? "var(--bubble-self-muted)" : "var(--text-muted)";
  const chipBg = isSelf ? "var(--bubble-self-chip)" : "var(--bg-subtle)";
  const chipColor = isSelf ? "var(--bubble-self-text)" : "var(--text-secondary)";
  const playBg = isSelf ? "var(--bubble-self-play-bg)" : "var(--accent)";
  const playFg = isSelf ? "var(--bubble-self-play-fg)" : "#ffffff";

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`flex w-full min-w-[240px] max-w-[min(310px,80vw)] items-center gap-2.5 rounded-2xl px-3 py-2.5 shadow-[var(--shadow-sm)] ${
        isSelf
          ? "bubble-self"
          : "border border-[var(--border-color)]/70 bg-[var(--bg-bubble-other)] text-[var(--text-primary)] backdrop-blur-sm"
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          setEndedFull(false);
        }}
        onPause={() => setPlaying(false)}
        onEnded={(e) => {
          setPlaying(false);
          setEndedFull(true);
          if (duration <= 0 && e.currentTarget.currentTime > 0) {
            setDuration(e.currentTarget.currentTime);
          }
          setCurrentTime(duration > 0 ? duration : e.currentTarget.currentTime);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          } else {
            void resolveDurationFallback();
          }
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          if (!playing) setCurrentTime(e.currentTarget.currentTime);
        }}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
        style={{ backgroundColor: playBg, color: playFg }}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-sm transition-transform duration-150 hover:scale-105 active:scale-95"
      >
        {playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="ml-0.5 h-4 w-4 fill-current" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        {/* Scrubbable waveform + smooth left-to-right progress track */}
        <div
          onClick={handleSeekBar}
          role="slider"
          aria-label="Seek voice message"
          aria-valuenow={Math.round(progressPct)}
          aria-valuemin={0}
          aria-valuemax={100}
          tabIndex={0}
          className="relative flex h-7 cursor-pointer items-center gap-[2px]"
        >
          {bars.map((heightPct, idx) => {
            const barCenter = (idx + 0.5) / bars.length;
            const active = barCenter <= progressRatio;
            return (
              <span
                key={idx}
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: active ? barActiveColor : barInactiveColor,
                }}
                className="flex-1 rounded-full transition-colors duration-100"
              />
            );
          })}

          {/* Continuous glowing playhead dot moving smoothly left -> right */}
          <span
            style={{
              left: `${progressPct}%`,
              backgroundColor: barActiveColor,
              boxShadow: isSelf
                ? "0 0 0 3px var(--bubble-self-ring)"
                : "0 0 0 3px var(--accent-soft)",
            }}
            className={`pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-150 ${
              progressPct > 0 || playing ? "opacity-100" : "opacity-0"
            }`}
          />
        </div>

        {/* Continuous bottom thin progress line */}
        <div
          onClick={handleSeekBar}
          style={{ backgroundColor: barInactiveColor }}
          className="mt-1 h-[3px] w-full cursor-pointer overflow-hidden rounded-full"
        >
          <div
            style={{ width: `${progressPct}%`, backgroundColor: barActiveColor }}
            className="h-full rounded-full"
          />
        </div>

        <div
          style={{ color: mutedTextColor }}
          className="mt-1 flex items-center justify-between text-[10px] font-medium"
        >
          <span>
            {duration > 0
              ? `${formatDuration(currentTime)} / ${formatDuration(duration)}`
              : formatDuration(currentTime)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleSpeed}
              title="Playback speed"
              style={{ backgroundColor: chipBg, color: chipColor }}
              className="rounded-full px-1.5 py-0.5 text-[9px] font-bold transition hover:opacity-90"
            >
              {speed}x
            </button>
            <a
              href={`${src}?download=1`}
              title="Download audio"
              onClick={(e) => e.stopPropagation()}
              style={{ color: mutedTextColor }}
              className="opacity-85 transition hover:opacity-100"
            >
              <Download className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
