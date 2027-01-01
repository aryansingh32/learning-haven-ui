import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, XCircle, Loader2 } from "lucide-react";
import { api } from "@/services/api.svc";
import { usePageCms } from "@/hooks/usePageCms";

interface VerifyResult {
  valid: boolean;
  message?: string;
  certificate?: {
    topic: string;
    issued_to: string;
    issued_at: string;
    verification_code: string;
  };
}

export default function CertificateVerifyPage() {
  const { code = "" } = useParams<{ code: string }>();
  const { content: careerCms } = usePageCms("careers_and_community", {
    certificateAuthenticCopy: "This certificate was issued by Forge and is authentic.",
  });

  const { data, isLoading, isError, refetch, isFetching } = useQuery<VerifyResult>({
    queryKey: ["certificate-verify", code],
    queryFn: () => api.get(`/certificates/verify/${code}`),
    enabled: Boolean(code),
    retry: false,
  });

  useEffect(() => {
    document.title = data?.valid ? "Verified Certificate · FORGE" : "Certificate Verification · FORGE";
  }, [data]);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <div aria-hidden="true" className="forge-heat-rail h-2.5 w-full shrink-0" />
      <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg">
        {isLoading ? (
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p>Verifying certificate…</p>
          </div>
        ) : data?.valid && data.certificate ? (
          <div className="overflow-hidden rounded-[4px_4px_26px_26px] border border-learn/35 bg-reward-foreground text-white text-center shadow-[var(--shadow-card-hover)]">
            <div aria-hidden="true" className="forge-heat-rail h-2 w-full" />
            <div className="p-8">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-success text-success-foreground">
              <BadgeCheck className="h-7 w-7" />
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-learn mb-2">Verified Certificate</p>
            <h1 className="font-display text-2xl font-extrabold mb-1">{data.certificate.topic}</h1>
            <p className="text-sidebar-muted mb-4">
              Awarded to <strong className="text-white">{data.certificate.issued_to}</strong>
            </p>
            <p className="text-xs text-sidebar-muted">
              Issued on {new Date(data.certificate.issued_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
            <p className="mt-4 text-[11px] font-mono text-sidebar-muted break-all">
              Verification code: {data.certificate.verification_code}
            </p>
            <p className="mt-6 text-xs text-sidebar-muted">
              {careerCms.certificateAuthenticCopy}
            </p>
            </div>
          </div>
        ) : isError && !data ? (
          <div role="alert" className="overflow-hidden rounded-[4px_4px_26px_26px] border border-border/80 bg-card text-foreground text-center shadow-[var(--shadow-card)]">
            <div aria-hidden="true" className="h-1.5 w-full bg-practise" />
            <div className="p-8 space-y-4">
            <h1 className="font-display text-xl font-bold">Couldn&apos;t verify right now</h1>
            <p className="text-sm text-muted-foreground">
              We had trouble reaching the verification service. Please try again.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-ink-foreground hover:bg-ink/90 disabled:opacity-50"
            >
              Try again
            </button>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-[4px_4px_26px_26px] border border-border/80 bg-card text-foreground text-center shadow-[var(--shadow-card)]">
            <div aria-hidden="true" className="h-1.5 w-full bg-destructive" />
            <div className="p-8">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <XCircle className="h-7 w-7" />
            </div>
            <h1 className="font-display text-xl font-bold mb-2">Certificate Not Found</h1>
            <p className="text-sm text-muted-foreground">
              We couldn't verify a certificate with this code. It may have been entered incorrectly or the certificate may not exist.
            </p>
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
