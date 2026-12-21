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
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);

  const src = `/api/files/${file.id}/content`;
  const speed = SPEEDS[speedIndex];

  // Deterministic faux-waveform bar heights seeded by file.id (clean Messenger/Telegram look, 0 CPU overhead)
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

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = speed;
  }, [speed]);

  function togglePlay(e: React.MouseEvent) {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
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
  }

  function cycleSpeed(e: React.MouseEvent) {
    e.stopPropagation();
    setSpeedIndex((i) => (i + 1) % SPEEDS.length);
  }

  const progressRatio = duration > 0 ? Math.min(currentTime / duration, 1) : 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`flex w-full min-w-[230px] max-w-[min(300px,78vw)] items-center gap-2.5 rounded-2xl px-3 py-2.5 shadow-[var(--shadow-sm)] ${
        isSelf
          ? "bubble-self text-white"
          : "border border-[var(--border-color)]/70 bg-[var(--bg-bubble-other)] text-[var(--text-primary)] backdrop-blur-sm"
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 ${
          isSelf
            ? "bg-white text-blue-600 shadow-sm"
            : "bg-[var(--accent)] text-white shadow-sm"
        }`}
      >
        {playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="ml-0.5 h-4 w-4 fill-current" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        {/* Scrubbable waveform */}
        <div
          onClick={handleSeekBar}
          role="slider"
          aria-label="Seek voice message"
          aria-valuenow={Math.round(progressRatio * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          tabIndex={0}
          className="flex h-7 cursor-pointer items-center gap-[2px]"
        >
          {bars.map((heightPct, idx) => {
            const barPos = idx / bars.length;
            const active = barPos <= progressRatio;
            return (
              <span
                key={idx}
                style={{ height: `${heightPct}%` }}
                className={`flex-1 rounded-full transition-colors duration-150 ${
                  active
                    ? isSelf
                      ? "bg-white"
                      : "bg-[var(--accent)]"
                    : isSelf
                      ? "bg-white/38"
                      : "bg-slate-400/40 dark:bg-white/25"
                }`}
              />
            );
          })}
        </div>

        <div
          className={`mt-1 flex items-center justify-between text-[10px] font-medium ${
            isSelf ? "text-white/85" : "text-[var(--text-muted)]"
          }`}
        >
          <span>
            {formatDuration(playing || currentTime > 0 ? currentTime : duration)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleSpeed}
              title="Playback speed"
              className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold transition ${
                isSelf
                  ? "bg-white/20 text-white hover:bg-white/30"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              {speed}x
            </button>
            <a
              href={`${src}?download=1`}
              title="Download audio"
              onClick={(e) => e.stopPropagation()}
              className="opacity-80 hover:opacity-100"
            >
              <Download className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
