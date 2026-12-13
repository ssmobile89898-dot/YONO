import { useState } from 'react';
import { EMBLEM_IMAGES, YonoGame } from '../data/yonoGames';

interface GameEmblemProps {
  game: YonoGame;
  size?: 'sm' | 'md' | 'lg';
}

export function GameEmblem({ game, size = 'md' }: GameEmblemProps) {
  const [imgError, setImgError] = useState(false);

  const sizeClasses = {
    sm: 'w-12 h-12 rounded-xl',
    md: 'w-14 h-14 rounded-xl',
    lg: 'w-16 h-16 rounded-2xl',
  }[size];

  const hasCustomLogo =
    Boolean(game.logoUrl) &&
    /^(\/uploads\/|https?:\/\/)/i.test(game.logoUrl) &&
    !imgError;

  if (hasCustomLogo) {
    return (
      <div
        className={`${sizeClasses} shrink-0 overflow-hidden bg-slate-900 border border-slate-200/80 dark:border-slate-700/80`}
      >
        <img
          src={game.logoUrl}
          alt={`${game.name} logo`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const isGeneratedEmblem =
    game.emblemVariant === 'rummy' ||
    game.emblemVariant === 'slots' ||
    game.emblemVariant === 'vip';

  if (isGeneratedEmblem && !imgError) {
    const src = EMBLEM_IMAGES[game.emblemVariant as 'rummy' | 'slots' | 'vip'];
    return (
      <div
        className={`${sizeClasses} shrink-0 overflow-hidden bg-slate-900 border border-slate-200/80 dark:border-slate-700/80`}
      >
        <img
          src={src}
          alt={`${game.name} app emblem`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const palette = {
    'geometric-emerald': {
      bg: 'from-emerald-950 via-emerald-900 to-slate-900',
      ring: 'stroke-emerald-400/50',
      text: 'text-emerald-300',
    },
    'geometric-gold': {
      bg: 'from-amber-950 via-slate-900 to-slate-950',
      ring: 'stroke-amber-400/55',
      text: 'text-amber-300',
    },
    'geometric-slate': {
      bg: 'from-slate-800 via-slate-900 to-slate-950',
      ring: 'stroke-emerald-400/40',
      text: 'text-slate-100',
    },
    rummy: {
      bg: 'from-emerald-950 to-slate-900',
      ring: 'stroke-emerald-400/50',
      text: 'text-emerald-300',
    },
    slots: {
      bg: 'from-amber-950 to-slate-900',
      ring: 'stroke-amber-400/50',
      text: 'text-amber-300',
    },
    vip: {
      bg: 'from-slate-900 to-emerald-950',
      ring: 'stroke-amber-300/50',
      text: 'text-amber-200',
    },
  }[game.emblemVariant];

  return (
    <div
      className={`${sizeClasses} shrink-0 relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${palette.bg} border border-slate-200/80 dark:border-slate-700/80`}
      aria-label={`${game.name} emblem`}
    >
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 w-full h-full opacity-75"
        aria-hidden="true"
      >
        <rect
          x="6"
          y="6"
          width="52"
          height="52"
          rx="12"
          fill="none"
          className={palette.ring}
          strokeWidth="1.5"
        />
        <path
          d="M32 10 L54 32 L32 54 L10 32 Z"
          fill="none"
          className={palette.ring}
          strokeWidth="1"
          opacity="0.45"
        />
      </svg>
      <span className={`relative font-display font-bold text-sm tracking-tight ${palette.text}`}>
        {game.accentCode}
      </span>
    </div>
  );
}
