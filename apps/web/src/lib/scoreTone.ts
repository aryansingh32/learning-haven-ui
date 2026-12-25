/** Shared color-coding helpers for 0–100 readiness / assessment scores across Forge Web. */
export function scoreTextClass(score: number): string {
  if (score >= 70) return 'text-success-text';
  if (score >= 40) return 'text-primary';
  return 'text-reward-text';
}

export function scoreBarClass(score: number): string {
  if (score >= 70) return 'bg-success';
  if (score >= 40) return 'bg-primary';
  return 'bg-reward';
}
