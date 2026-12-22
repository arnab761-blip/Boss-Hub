import React, { useMemo } from "react";

export interface WordEffectBurst {
  id: string;
  emoji: string;
  word?: string;
}

interface WordEffectOverlayProps {
  burst: WordEffectBurst | null;
}

export const WordEffectOverlay: React.FC<WordEffectOverlayProps> = ({ burst }) => {
  const particles = useMemo(() => {
    if (!burst) return [];
    const count = 20;
    return Array.from({ length: count }, (_, idx) => {
      const spread = (idx / (count - 1)) * 90 + 5; // 5% -> 95% across screen
      const jitter = ((idx * 37) % 11) - 5;
      const drift = (((idx * 29) % 21) - 10) * 8; // -80px -> +80px
      const delay = (idx % 7) * 0.065;
      const duration = 1.65 + (idx % 5) * 0.14;
      const size = 24 + (idx % 4) * 9;
      const rotate = ((idx * 43) % 70) - 35;
      return {
        key: `${burst.id}_${idx}`,
        left: `${Math.min(96, Math.max(4, spread + jitter))}%`,
        drift: `${drift}px`,
        delay: `${delay}s`,
        duration: `${duration}s`,
        size: `${size}px`,
        rotate: `${rotate}deg`,
      };
    });
  }, [burst]);

  if (!burst) return null;

  return (
    <div
      key={burst.id}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[100] overflow-hidden"
    >
      {/* Subtle floating banner pill */}
      {burst.word && (
        <div className="word-effect-badge absolute left-1/2 top-16 -translate-x-1/2 rounded-full border border-white/30 bg-black/55 px-4 py-1.5 text-sm font-semibold text-white shadow-xl backdrop-blur-md">
          <span className="mr-1.5 text-base">{burst.emoji}</span>
          <span>{burst.word}</span>
        </div>
      )}

      {/* GPU-accelerated rising emoji particles */}
      {particles.map((p) => (
        <span
          key={p.key}
          className="word-effect-particle absolute bottom-[-40px] select-none will-change-transform"
          style={
            {
              left: p.left,
              fontSize: p.size,
              animationDelay: p.delay,
              animationDuration: p.duration,
              "--we-drift": p.drift,
              "--we-rotate": p.rotate,
            } as React.CSSProperties
          }
        >
          {burst.emoji}
        </span>
      ))}
    </div>
  );
};
