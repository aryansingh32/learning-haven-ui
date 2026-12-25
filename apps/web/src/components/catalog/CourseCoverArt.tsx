import { cn } from '@/lib/utils';

type CoverTheme = {
  bg: string;
  fg: string;
  accent: string;
  muted: string;
  tag: string;
};

const COVER_THEMES: CoverTheme[] = [
  { bg: '#F2C14E', fg: '#171A35', accent: '#171A35', muted: 'rgba(23,26,53,0.14)', tag: 'Foundations' },
  { bg: '#2A63BC', fg: '#FFFFFF', accent: '#F2C14E', muted: 'rgba(255,255,255,0.18)', tag: 'DSA' },
  { bg: '#6B3FA0', fg: '#FFFFFF', accent: '#A9D3EF', muted: 'rgba(255,255,255,0.16)', tag: 'Patterns' },
  { bg: '#E8954A', fg: '#171A35', accent: '#171A35', muted: 'rgba(23,26,53,0.14)', tag: 'Build' },
  { bg: '#A9D3EF', fg: '#171A35', accent: '#2A63BC', muted: 'rgba(23,26,53,0.12)', tag: 'Web' },
];

function pickTheme(seed: string, title: string): { theme: CoverTheme; variant: number } {
  const t = title.toLowerCase();
  if (t.includes('system') || t.includes('design')) return { theme: COVER_THEMES[1], variant: 1 };
  if (t.includes('backend') || t.includes('api')) return { theme: COVER_THEMES[2], variant: 2 };
  if (t.includes('pattern')) return { theme: COVER_THEMES[2], variant: 2 };
  if (t.includes('dsa') || t.includes('algorithm')) return { theme: COVER_THEMES[1], variant: 1 };
  if (t.includes('foundation') || t.includes('programming')) return { theme: COVER_THEMES[0], variant: 0 };
  if (t.includes('html') || t.includes('css') || t.includes('web')) return { theme: COVER_THEMES[4], variant: 4 };
  if (t.includes('calc') || t.includes('habit') || t.includes('build')) return { theme: COVER_THEMES[3], variant: 3 };
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const idx = hash % COVER_THEMES.length;
  return { theme: COVER_THEMES[idx], variant: idx };
}

/**
 * Authored geometric SVG cover art for courses and challenges lacking an uploaded image.
 * Replaces bare lone-letter fallbacks with recognizable engineering geometry using Forge stage colours.
 */
export function CourseCoverArt({
  id,
  title,
  label,
  compact = false,
  className,
}: {
  id: string;
  title: string;
  label?: string;
  compact?: boolean;
  className?: string;
}) {
  const { theme, variant } = pickTheme(id, title);
  const badgeLabel = label || (title.length > 18 ? theme.tag : title);

  return (
    <div
      aria-hidden="true"
      className={cn('relative flex h-full w-full items-center justify-center overflow-hidden', className)}
      style={{ backgroundColor: theme.bg, color: theme.fg }}
    >
      {compact ? (
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
          {variant === 0 && (
            <>
              <rect x="12" y="14" width="24" height="6" rx="3" fill={theme.muted} />
              <circle cx="38" cy="36" r="16" stroke={theme.accent} strokeWidth="4.5" opacity="0.28" />
              <circle cx="38" cy="36" r="7" fill={theme.accent} opacity="0.9" />
            </>
          )}
          {variant === 1 && (
            <>
              <line x1="32" y1="18" x2="18" y2="42" stroke={theme.muted} strokeWidth="4" />
              <line x1="32" y1="18" x2="46" y2="42" stroke={theme.muted} strokeWidth="4" />
              <circle cx="32" cy="18" r="8" fill={theme.accent} />
              <circle cx="18" cy="42" r="6.5" fill={theme.fg} opacity="0.9" />
              <circle cx="46" cy="42" r="6.5" fill={theme.fg} opacity="0.9" />
            </>
          )}
          {variant === 2 && (
            <>
              <rect x="13" y="13" width="16" height="16" rx="5" fill={theme.muted} />
              <rect x="35" y="13" width="16" height="16" rx="5" fill={theme.accent} opacity="0.92" />
              <rect x="13" y="35" width="16" height="16" rx="5" fill={theme.fg} opacity="0.28" />
              <rect x="35" y="35" width="16" height="16" rx="5" fill={theme.muted} />
            </>
          )}
          {variant === 3 && (
            <>
              <rect x="12" y="16" width="40" height="32" rx="8" stroke={theme.accent} strokeWidth="4" opacity="0.3" />
              <rect x="20" y="25" width="14" height="6" rx="3" fill={theme.accent} opacity="0.9" />
              <rect x="20" y="35" width="24" height="6" rx="3" fill={theme.muted} />
            </>
          )}
          {variant === 4 && (
            <>
              <rect x="12" y="14" width="40" height="36" rx="8" fill={theme.muted} />
              <rect x="18" y="20" width="28" height="7" rx="3" fill={theme.accent} opacity="0.9" />
              <rect x="18" y="31" width="13" height="13" rx="3.5" fill={theme.fg} opacity="0.2" />
              <rect x="34" y="31" width="12" height="13" rx="3.5" fill={theme.accent} opacity="0.45" />
            </>
          )}
        </svg>
      ) : (
        <svg
          viewBox="0 0 320 150"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 h-full w-full"
        >
        {variant === 0 && (
          <>
            <rect x="20" y="22" width="120" height="14" rx="7" fill={theme.muted} />
            <rect x="20" y="46" width="84" height="14" rx="7" fill={theme.muted} />
            <rect x="20" y="70" width="152" height="14" rx="7" fill={theme.muted} />
            <circle cx="242" cy="56" r="34" stroke={theme.accent} strokeWidth="6" opacity="0.24" />
            <circle cx="242" cy="56" r="14" fill={theme.accent} opacity="0.85" />
            <rect x="200" y="106" width="84" height="10" rx="5" fill={theme.accent} opacity="0.3" />
          </>
        )}
        {variant === 1 && (
          <>
            <line x1="205" y1="36" x2="255" y2="76" stroke={theme.muted} strokeWidth="5" />
            <line x1="205" y1="36" x2="170" y2="86" stroke={theme.muted} strokeWidth="5" />
            <line x1="255" y1="76" x2="290" y2="112" stroke={theme.muted} strokeWidth="5" />
            <line x1="255" y1="76" x2="225" y2="118" stroke={theme.muted} strokeWidth="5" />
            <circle cx="205" cy="36" r="12" fill={theme.accent} />
            <circle cx="170" cy="86" r="9" fill={theme.fg} opacity="0.8" />
            <circle cx="255" cy="76" r="11" fill={theme.fg} opacity="0.9" />
            <circle cx="290" cy="112" r="8" fill={theme.muted} />
            <circle cx="225" cy="118" r="8" fill={theme.muted} />
            <rect x="24" y="28" width="96" height="8" rx="4" fill={theme.muted} />
            <rect x="24" y="46" width="64" height="8" rx="4" fill={theme.muted} />
          </>
        )}
        {variant === 2 && (
          <>
            <rect x="176" y="20" width="38" height="38" rx="10" fill={theme.muted} />
            <rect x="224" y="20" width="38" height="38" rx="10" fill={theme.accent} opacity="0.9" />
            <rect x="272" y="20" width="38" height="38" rx="10" fill={theme.muted} />
            <rect x="176" y="68" width="38" height="38" rx="10" fill={theme.fg} opacity="0.22" />
            <rect x="224" y="68" width="38" height="38" rx="10" fill={theme.muted} />
            <rect x="272" y="68" width="38" height="38" rx="10" fill={theme.accent} opacity="0.45" />
            <path d="M24 38H124M24 58H92M24 78H110" stroke={theme.muted} strokeWidth="7" strokeLinecap="round" />
          </>
        )}
        {variant === 3 && (
          <>
            <rect x="190" y="24" width="102" height="72" rx="14" stroke={theme.accent} strokeWidth="5" opacity="0.28" />
            <rect x="206" y="42" width="32" height="12" rx="4" fill={theme.accent} opacity="0.85" />
            <rect x="246" y="42" width="30" height="12" rx="4" fill={theme.muted} />
            <rect x="206" y="64" width="70" height="12" rx="4" fill={theme.muted} />
            <rect x="24" y="34" width="120" height="12" rx="6" fill={theme.muted} />
            <rect x="24" y="58" width="82" height="12" rx="6" fill={theme.muted} />
          </>
        )}
        {variant === 4 && (
          <>
            <rect x="176" y="22" width="120" height="92" rx="14" fill={theme.muted} />
            <rect x="188" y="34" width="96" height="14" rx="4" fill={theme.accent} opacity="0.85" />
            <rect x="188" y="56" width="44" height="46" rx="6" fill={theme.fg} opacity="0.16" />
            <rect x="240" y="56" width="44" height="20" rx="6" fill={theme.fg} opacity="0.16" />
            <rect x="240" y="82" width="44" height="20" rx="6" fill={theme.accent} opacity="0.35" />
          </>
        )}
      </svg>
      )}

      {!compact && (
        <div className="relative z-10 mt-auto flex w-full items-end justify-end p-3">
          <span
            className="rounded-full px-2.5 py-0.5 font-sans text-[13px] leading-4 font-semibold"
            style={{ backgroundColor: theme.muted, color: theme.fg }}
          >
            {badgeLabel}
          </span>
        </div>
      )}
    </div>
  );
}
