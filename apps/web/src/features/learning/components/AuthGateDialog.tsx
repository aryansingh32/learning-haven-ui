import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, X } from 'lucide-react';
import { storePendingRedirect } from '@/lib/authRedirect';

interface AuthGateDialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  draftSavedLocally?: boolean;
}

/**
 * Native <dialog> modal shown when an unauthenticated guest clicks Run, Submit,
 * or enters Chapter 2+. Preserves page scroll containment (`overscroll-behavior`)
 * and routes cleanly to /signin or /signup while keeping the current return URL.
 */
export function AuthGateDialog({
  open,
  onClose,
  title = 'Sign in to run code on the server',
  description = 'Your local editor draft is safe in this browser. Sign in to run checks inside Forge’s isolated sandbox and save progress to your account.',
  draftSavedLocally = true,
}: AuthGateDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    if (dialogRef.current) dialogRef.current.returnValue = '';
    onClose();
  };

  const goAuth = (path: '/signin' | '/signup') => {
    storePendingRedirect(location);
    handleClose();
    navigate(path, { state: { from: location } });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="auth-gate-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className="m-auto w-[min(92vw,440px)] rounded-2xl border border-border bg-card p-6 text-foreground shadow-card-hover backdrop:bg-foreground/30 backdrop:backdrop-blur-[2px] overscroll-contain open:block"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 id="auth-gate-title" className="font-display text-[22px] leading-[28px] font-bold text-foreground">
            {title}
          </h2>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close dialog"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>

      {draftSavedLocally && (
        <p className="mt-3 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-[13px] font-semibold text-foreground">
          Code saved in browser storage — it restores automatically after signing in.
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
        <button
          type="button"
          autoFocus
          onClick={handleClose}
          className="min-h-11 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
        >
          Keep reading
        </button>
        <button
          type="button"
          onClick={() => goAuth('/signin')}
          className="min-h-11 rounded-full border border-primary/40 px-4 text-sm font-semibold text-primary hover:bg-primary/10 transition-colors"
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => goAuth('/signup')}
          className="min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
        >
          Create free account
        </button>
      </div>
    </dialog>
  );
}
