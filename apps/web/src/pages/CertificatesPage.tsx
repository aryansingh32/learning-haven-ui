import { useState } from "react";
import { Download, Share2, Award, Calendar, ExternalLink, BadgeCheck, Trophy, AlertCircle, Check, Copy, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useApiQuery } from "@/hooks/useApi";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, EmptyState } from "@/components/shared";
import { useAuth } from "@/context/AuthContext";
import { usePageCms } from "@/hooks/usePageCms";
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from "@/lib/motion";
import { toast } from "sonner";
import { api } from "@/services/api.svc";
import { cn } from "@/lib/utils";

const CertificatesPage = () => {
  const { user } = useAuth();
  const reduce = useReducedMotion();
  const { content: careerCms } = usePageCms("careers_and_community", {
    certificatesTitle: "Certificates",
  });
  const [copiedVerify, setCopiedVerify] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const downloadCertificate = async (cert: any) => {
    if (!cert?.id) return;
    setDownloadingId(cert.id);
    try {
      const blob = (await api.get(`/certificates/${cert.id}/pdf`, { responseType: 'blob' })) as unknown as Blob;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(cert.topic || 'certificate').replace(/\s+/g, '-').toLowerCase()}-certificate.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      toast.error("Could not download the certificate. Please try again.");
    } finally {
      setDownloadingId(null);
    }
  };

  const { data: profile } = useApiQuery<any>(['user-profile'], '/users/me');

  const { data: certificates, isLoading: certsLoading, isError: certsError, refetch: refetchCerts, isFetching: certsFetching } = useApiQuery<any[]>(
    ['user-certificates'],
    '/certificates',
    { select: (body: any) => (Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : []) }
  );

  const userName = profile?.full_name || (user as any)?.full_name || 'Learner';

  const getShareText = (certName: string) =>
    `I just earned a certificate in "${certName}" on Forge!\n\n#DSA #CodingJourney #Placements`;

  if (certsLoading) {
    return (
      <div className="w-full max-w-[1560px] mx-auto space-y-6" aria-busy="true">
        <h1 className="sr-only">Certificates</h1>
        <Skeleton className="h-12 w-56 rounded-lg" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    );
  }

  if (certsError && !certificates) {
    return (
      <div className="w-full max-w-[1560px] mx-auto py-12">
        <div role="alert" className="border-y border-border py-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-error shrink-0" aria-hidden="true" />
            <p className="text-base text-foreground">Could not load your certificates right now.</p>
          </div>
          <button
            type="button"
            onClick={() => refetchCerts()}
            disabled={certsFetching}
            className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const activeCert = certificates?.[0];
  const verifyUrl = activeCert
    ? `${window.location.origin}/certificates/verify/${activeCert.verification_code || activeCert.id}`
    : '';

  return (
    <div className="w-full max-w-[1560px] mx-auto space-y-6 pb-12 md:pb-10">
      <PageHeader
        tone="career"
        icon={<Award className="h-5 w-5 text-primary" aria-hidden="true" />}
        title={careerCms.certificatesTitle}
        description="Your verified achievements and downloadable PDF credentials."
        actions={
          <Link
            to="/settings/portfolio"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline underline-offset-4"
          >
            Manage on public portfolio
          </Link>
        }
      />

      {activeCert ? (
        <>
          {/* Single filled highlight block — credential frame with gentle gold wash */}
          <motion.section
            aria-label="Latest certificate"
            initial={reduce ? false : SCALE_IN_PROPS.initial}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
            className="rounded-2xl border border-learn/40 bg-gradient-to-br from-card via-card to-learn/[0.07] p-6 sm:p-8 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4 min-w-0">
                <span className="w-12 h-12 rounded-xl bg-learn text-learn-foreground flex items-center justify-center shrink-0">
                  <Award className="w-6 h-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm text-muted-foreground">Certificate of achievement</p>
                  <h2 className="font-display text-[22px] leading-[28px] sm:text-[26px] sm:leading-[32px] font-bold text-foreground">
                    {activeCert.topic || "DSA Mastery"}
                  </h2>
                  <p className="text-base text-muted-foreground">
                    Awarded to <strong className="font-semibold text-foreground">{userName}</strong>
                  </p>
                </div>
              </div>
              {activeCert.verification_code && (
                <p className="text-sm text-muted-foreground tabular-nums">
                  Code: <span className="font-mono text-foreground">{activeCert.verification_code}</span>
                </p>
              )}
            </div>

            <div className="forge-heat-rail h-1 rounded-full" aria-hidden="true" />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => downloadCertificate(activeCert)}
                disabled={downloadingId === activeCert.id}
                className="forge-press inline-flex min-h-11 items-center justify-center gap-2 px-6 rounded-full bg-ink text-ink-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
              >
                {downloadingId === activeCert.id ? (
                  <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <Download className="w-4 h-4" aria-hidden="true" />
                )}
                {downloadingId === activeCert.id ? 'Preparing…' : 'Download PDF'}
              </button>
              <a
                href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(verifyUrl)}`}
                target="_blank"
                rel="noreferrer"
                className="forge-press inline-flex min-h-11 items-center justify-center gap-2 px-5 rounded-full border border-border text-sm font-semibold text-primary hover:bg-secondary transition-colors"
              >
                <Share2 className="w-4 h-4" aria-hidden="true" /> Share on LinkedIn
              </a>
            </div>
          </motion.section>

          {/* Open share section (no duplicate card preview) */}
          <section className="space-y-3">
            <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
              Share your verification link
            </h2>
            <p className="text-sm text-muted-foreground max-w-[68ch] whitespace-pre-line leading-6">
              {getShareText(activeCert.topic || 'DSA Mastery')}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  navigator.clipboard.writeText(verifyUrl).then(
                    () => {
                      setCopiedVerify(true);
                      toast.success('Verification link copied');
                      setTimeout(() => setCopiedVerify(false), 2000);
                    },
                    () => toast.error('Could not copy link.')
                  )
                }
                className={cn(
                  "forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors",
                  copiedVerify
                    ? "border-success/40 bg-success/15 text-success-text"
                    : "border-border text-foreground hover:bg-secondary"
                )}
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={copiedVerify ? "copied" : "copy"}
                    initial={reduce ? false : SCALE_IN_PROPS.initial}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reduce ? undefined : SCALE_IN_PROPS.exit}
                    transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                    className="inline-flex items-center gap-1.5"
                  >
                    {copiedVerify ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        Link copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                        Copy link
                      </>
                    )}
                  </motion.span>
                </AnimatePresence>
              </button>
              {[
                { label: 'Twitter / X', onClick: () => window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(getShareText(activeCert.topic || 'DSA Mastery') + '\n' + verifyUrl)}`, '_blank') },
                { label: 'WhatsApp', onClick: () => window.open(`https://wa.me/?text=${encodeURIComponent(getShareText(activeCert.topic || 'DSA Mastery') + '\n' + verifyUrl)}`, '_blank') },
              ].map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  className="forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  {action.label}
                </button>
              ))}
            </div>
          </section>

          {/* All certificates open list */}
          <section className="space-y-3">
            <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
              All certificates ({certificates.length})
            </h2>
            <ul className="divide-y divide-border">
              {certificates.map((cert, i) => (
                <motion.li
                  key={cert.id || cert.verification_code || i}
                  initial={reduce ? false : { opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: reduce ? 0 : MOTION_DURATION.ui,
                    ease: MOTION_EASE.out,
                    delay: reduce ? 0 : Math.min(i, 5) * 0.02,
                  }}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-4 py-3.5"
                >
                  <span className="w-9 h-9 rounded-lg bg-learn text-learn-foreground flex items-center justify-center shrink-0">
                    <BadgeCheck className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-base font-semibold text-foreground">{cert.topic || "Track mastery"}</p>
                    <p className="text-sm text-muted-foreground inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {new Date(cert.created_at || cert.date).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadCertificate(cert)}
                    disabled={downloadingId === cert.id}
                    aria-label={`Download certificate: ${cert.topic || 'certificate'}`}
                    className="forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60 shrink-0"
                  >
                    {downloadingId === cert.id ? (
                      <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden="true" />
                    )}
                    PDF
                  </button>
                </motion.li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <EmptyState
          icon={<Trophy className="w-5 h-5" aria-hidden="true" />}
          title="No certificates yet"
          description="Complete a learning path to earn your first verified certificate with a QR verification code."
          actionLabel="Start learning"
          actionTo="/courses"
        />
      )}
    </div>
  );
};

export default CertificatesPage;
