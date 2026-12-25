import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

interface ProgressRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
  label?: string;
  sublabel?: string;
}

export function ProgressRing({ value, max = 100, size = 120, strokeWidth = 10, className, label, sublabel }: ProgressRingProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  // Guard 0/0 (e.g. a topic with no problems yet), which would draw NaN.
  const progress = max > 0 && Number.isFinite(value) ? Math.min(Math.max(value / max, 0), 1) : 0;
  const offset = circumference - progress * circumference;

  return (
    <div className={cn("relative inline-flex flex-col items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="hsl(var(--secondary))"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="forge-ring-draw"
          style={{ "--ring-c": circumference, "--ring-offset": offset } as CSSProperties}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {label && <span className="font-sans text-lg font-bold leading-none text-foreground tabular-nums">{label}</span>}
        {sublabel && <span className="mt-0.5 font-sans text-[13px] font-normal leading-4 text-muted-foreground tabular-nums">{sublabel}</span>}
      </div>
    </div>
  );
}
