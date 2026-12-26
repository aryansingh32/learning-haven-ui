import { CloudOff, Loader2, RefreshCw, WifiOff } from 'lucide-react';

export function ExamConnectionBanner({
  online,
  pendingCount,
  syncError,
  syncing,
  onRetry,
}: {
  online: boolean;
  pendingCount: number;
  syncError: string | null;
  syncing: boolean;
  onRetry: () => void;
}) {
  if (online && pendingCount === 0 && !syncError) return null;

  const isOffline = !online;
  const message = isOffline
    ? pendingCount > 0
      ? `You are offline. ${pendingCount} ${pendingCount === 1 ? 'answer is' : 'answers are'} stored on this device and will replay automatically when you reconnect.`
      : 'You are offline. Keep working safely; answers stay queued on this device until your connection returns.'
    : syncError
      ? syncError
      : `${pendingCount} ${pendingCount === 1 ? 'answer is' : 'answers are'} waiting to sync with the server.`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={
        isOffline
          ? 'border-b border-border bg-learn/15 px-4 sm:px-6 py-2 text-[13px] text-reward-text flex flex-wrap items-center justify-between gap-2'
          : 'border-b border-border bg-error/10 px-4 sm:px-6 py-2 text-[13px] text-error flex flex-wrap items-center justify-between gap-2'
      }
    >
      <span className="flex items-center gap-2 min-w-0 font-semibold">
        {isOffline ? (
          <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <CloudOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span>{message}</span>
      </span>

      <button
        type="button"
        onClick={onRetry}
        disabled={syncing || !online}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-foreground hover:bg-secondary disabled:cursor-not-allowed"
      >
        {syncing ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        {syncing ? 'Syncing…' : 'Sync now'}
      </button>
    </div>
  );
}
