import { useNavigate } from "react-router-dom";
import { Download, Share2, Award, Calendar, ExternalLink, BadgeCheck, Trophy, Globe, AlertCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useApiQuery } from "@/hooks/useApi";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { api } from "@/services/api.svc";

const CertificatesPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  // Drawn by the server from the certificate's template, with its verification QR code.
  const downloadCertificate = async (cert: any) => {
    if (!cert?.id) return;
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
      toast.error("Couldn't download the certificate. Please try again.");
    }
  };

  // Keep ALL existing API calls
  const { data: profile } = useApiQuery<any>(
    ['user-profile'],
    '/users/me'
  );

  // The API answers { success, data: [...] }; the page always showed "No certificates" before.
  const { data: certificates, isLoading: certsLoading, isError: certsError, refetch: refetchCerts, isFetching: certsFetching } = useApiQuery<any[]>(
    ['user-certificates'],
    '/certificates',
    { select: (body: any) => (Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : []) }
  );

  const userName = profile?.full_name || (user as any)?.full_name || 'Learner';

  // Generate share text for LinkedIn card
  const getShareText = (certName: string) =>
    `I just earned a certificate in "${certName}" on Forge!\n\nFrom problem solving 101 to real challenges — the structured approach works.\n\n#DSA #CodingJourney #Placements #LearningInPublic`;

  if (certsLoading) {
    return (
      <div className="max-w-7xl mx-auto space-y-4">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }

  if (certsError && !certificates) {
    return (
      <div className="max-w-7xl mx-auto py-12">
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center space-y-3">
          <AlertCircle className="h-6 w-6 text-destructive mx-auto" />
          <p className="text-sm font-medium text-foreground">Couldn&apos;t load your certificates right now.</p>
          <button
            type="button"
            onClick={() => refetchCerts()}
            disabled={certsFetching}
            className="px-4 py-2 rounded-xl border border-border bg-background text-sm font-medium hover:bg-secondary disabled:opacity-50"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const activeCert = certificates?.[0];

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 md:pb-8">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold text-foreground">Certificates</h1>
        <p className="text-xs text-muted-foreground mt-0.5">Your verified achievements & learning milestones</p>
      </div>

      {/* Credential portfolio (W2-A1): pick which certificates appear on the public page */}
      <Link to="/settings/portfolio"
        className="card-glass rounded-2xl p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border border-border/40 hover:border-primary/40 transition-colors">
        <span className="flex items-start gap-3">
          <Globe className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
          <span>
            <span className="block text-sm font-bold text-foreground">Show your certificates on a public portfolio</span>
            <span className="block text-xs text-muted-foreground">Choose which ones, alongside your projects and skills. Private until you turn it on.</span>
          </span>
        </span>
        <span className="text-xs font-bold text-primary shrink-0">Choose certificates →</span>
      </Link>

      {activeCert ? (
        <div className="rounded-2xl overflow-hidden gradient-golden p-6 sm:p-10 text-center text-reward-foreground relative">
          <div className="relative z-10">
            <motion.div
              initial={{ scale: 0.85 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 220, damping: 20 }}
            >
              <div className="w-16 h-16 mx-auto rounded-full bg-slate-950/10 text-reward-foreground flex items-center justify-center mb-4 ring-4 ring-slate-950/10">
                <Award className="w-8 h-8" aria-hidden="true" />
              </div>
            </motion.div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-reward-foreground/80 mb-2">Certificate of Achievement</p>
            <h2 className="text-xl sm:text-2xl font-extrabold mb-1 break-words">
              {activeCert.topic || "DSA Mastery"}
            </h2>
            <p className="text-sm text-reward-foreground/90 mb-1">Awarded to <strong>{userName}</strong></p>
            <p className="text-xs text-reward-foreground/80 mb-5 max-w-md mx-auto">
              For demonstrating exceptional skills in {activeCert.topic || "Data Structures and Algorithms"}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                onClick={() => downloadCertificate(activeCert)}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-950 text-white text-sm font-bold shadow-sm hover:bg-slate-900 transition-colors">
                <Download className="w-4 h-4" /> Download PDF
              </button>
              <button
                onClick={() => {
                  const certUrl = `${window.location.origin}/certificates/verify/${activeCert.verification_code || activeCert.id}`;
                  window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(certUrl)}`, '_blank');
                }}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white/20 text-white text-sm font-bold border border-white/30 hover:bg-white/30 transition-colors"
              >
                <Share2 className="w-4 h-4" /> Share on LinkedIn
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="card-glass rounded-2xl p-10 sm:p-14 text-center border border-dashed border-border/50">
          <div className="w-14 h-14 rounded-2xl bg-secondary/50 flex items-center justify-center mx-auto mb-4 opacity-30">
            <Trophy className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-foreground mb-1">No Certificates Yet</h2>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5">
            Complete a learning phase to earn your first verified certificate and showcase your DSA skills.
          </p>
          <button type="button" onClick={() => navigate('/courses')} className="px-5 py-2.5 rounded-xl gradient-golden text-reward-foreground text-sm font-bold shadow-sm hover:opacity-95 transition-opacity">
            Start Learning
          </button>
        </div>
      )}

      {/* LinkedIn Share Preview */}
      {activeCert && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="card-glass rounded-2xl p-4 sm:p-5"
        >
          <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
            <Share2 className="w-4 h-4 text-primary" />
            LinkedIn Share Preview
          </h2>
          <div className="bg-secondary/50 rounded-xl p-4 border border-border/50 mb-3">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-full gradient-golden flex items-center justify-center text-reward-foreground font-bold text-xs shrink-0">
                {userName.charAt(0)}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground truncate">{userName}</p>
                <p className="text-[11px] text-muted-foreground">Forge Certificate Holder</p>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground whitespace-pre-line leading-relaxed">
              {getShareText(activeCert.topic || 'DSA Mastery')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {["LinkedIn", "Twitter / X", "WhatsApp", "Copy Link"].map((platform, i) => {
              const shareLink = `${window.location.origin}/certificates/verify/${activeCert.verification_code || activeCert.id}`;
              const text = getShareText(activeCert.topic || 'DSA Mastery');
              let onClick = () => {};
              if (platform === "LinkedIn") onClick = () => window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareLink)}`, '_blank');
              else if (platform === "Twitter / X") onClick = () => window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text + '\n' + shareLink)}`, '_blank');
              else if (platform === "WhatsApp") onClick = () => window.open(`https://wa.me/?text=${encodeURIComponent(text + '\n' + shareLink)}`, '_blank');
              else if (platform === "Copy Link") onClick = () => {
                navigator.clipboard.writeText(shareLink).then(
                  () => toast.success('Certificate link copied!'),
                  () => toast.error('Couldn\'t copy link. Please copy it manually.')
                );
              };

              return (
              <motion.button
                key={platform}
                onClick={onClick}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.05 }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-secondary/30 text-foreground text-xs font-medium hover:bg-secondary/60 transition-all border border-border/40"
              >
                <ExternalLink className="w-3 h-3 text-primary" />
                {platform}
              </motion.button>
            )})}
          </div>
        </motion.div>
      )}

      {/* All Certificates */}
      {certificates && certificates.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="card-glass rounded-2xl p-4 sm:p-5"
        >
          <h2 className="text-sm font-bold text-foreground mb-3">All Achievements</h2>
          <div className="space-y-2">
            {certificates.map((cert, i) => (
              <motion.div
                key={cert.id || cert.verification_code || i}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35 + i * 0.05 }}
                className="flex items-center gap-3 p-3 rounded-xl bg-secondary/20 hover:bg-secondary/40 transition-all group"
              >
                <div className="w-10 h-10 rounded-xl gradient-golden text-reward-foreground flex items-center justify-center flex-shrink-0 shadow-sm">
                  <BadgeCheck className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-foreground group-hover:text-primary transition-colors break-words">
                    {cert.topic || "Track Mastery"}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <Calendar className="w-3 h-3 text-muted-foreground shrink-0" />
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {new Date(cert.created_at || cert.date).toLocaleDateString()}
                    </span>
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => downloadCertificate(cert)} aria-label={`Download certificate: ${cert.topic || 'certificate'}`} title="Download PDF" className="p-2 rounded-lg card-glass text-foreground hover:bg-secondary transition-all border border-border/40">
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => {
                    const url = `${window.location.origin}/certificates/verify/${cert.verification_code || cert.id}`;
                    window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`, '_blank');
                  }} aria-label="Share on LinkedIn" title="Share on LinkedIn" className="p-2 rounded-lg card-glass text-foreground hover:bg-secondary transition-all border border-border/40">
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default CertificatesPage;
