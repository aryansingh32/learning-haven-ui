import { Lock, Crown } from "lucide-react";

export function PremiumLockBadge({ isLocked = true, className = "" }: { isLocked?: boolean, className?: string }) {
  if (!isLocked) return null;
  
  return (
    <div className={`inline-flex items-center gap-1 bg-learn/15 border border-learn/40 text-reward-text px-2.5 py-0.5 rounded-full text-[13px] leading-4 font-semibold shrink-0 ${className}`}>
      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
      <Crown className="w-3.5 h-3.5" aria-hidden="true" />
      Pro
    </div>
  );
}
