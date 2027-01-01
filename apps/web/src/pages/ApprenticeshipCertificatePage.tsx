import { useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apprenticeshipService } from '@/features/apprenticeship/api/apprenticeship.service';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Download, Share2 } from "lucide-react";
import { usePageCms } from "@/hooks/usePageCms";
import { tracker } from "@/lib/tracker";

export default function ApprenticeshipCertificatePage() {
  const { code = "" } = useParams<{ code: string }>();
  const { content: careerCms } = usePageCms("careers_and_community", {
    certificateAuthenticCopy: "This certificate is authentic and was issued by Forge.",
  });

  useEffect(() => {
    tracker.track("certificate_viewed", { code });
  }, [code]);

  const query = useQuery({
    queryKey: ["apprenticeship-certificate", code],
    queryFn: () => apprenticeshipService.verifyCertificate(code),
    enabled: Boolean(code),
    // An unknown code is a definitive answer — don't make the visitor wait through retries.
    retry: false,
  });

  const certificate = query.data?.certificate;
  const programTitle = certificate?.program?.title || "FORGE Apprenticeship";
  const shareText = useMemo(() => {
    if (!certificate) return "";
    return `I'm excited to share that I've completed the ${programTitle} at FORGE.\n\nCertificate: ${window.location.href}\n\n#WebDevelopment #FORGE`;
  }, [certificate]);

  const shareOnLinkedIn = () => {
    tracker.track("certificate_linkedin_shared", { code });
    const url = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(window.location.href)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (!certificate) {
    return (
      <div className="container mx-auto max-w-4xl px-4 py-16">
        <Card>
          <CardContent className="py-16 text-center space-y-3 text-muted-foreground">
            {query.isLoading ? (
              "Verifying certificate..."
            ) : query.isError ? (
              <div role="alert" className="space-y-3">
                <p>Couldn&apos;t verify this certificate right now. Check your connection and try again.</p>
                <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching}>
                  Try again
                </Button>
              </div>
            ) : (
              "Certificate not found."
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div aria-hidden="true" className="forge-heat-rail h-2.5 w-full" />
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-10">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-6 w-6 text-success" />
          <div>
            <h1 className="font-display text-3xl font-extrabold">Verified Certificate</h1>
            <p className="text-muted-foreground">{careerCms.certificateAuthenticCopy}</p>
          </div>
        </div>

        <Card className="overflow-hidden rounded-[4px_4px_28px_28px] border border-learn/35 bg-reward-foreground text-white shadow-[var(--shadow-card-hover)]">
          <div aria-hidden="true" className="forge-heat-rail h-2 w-full" />
          <CardContent className="space-y-8 p-10">
            <div className="flex items-center justify-between">
              <Badge className="bg-success text-success-foreground hover:bg-success">Verified</Badge>
              <span className="text-sm text-sidebar-muted">{certificate.verification_code}</span>
            </div>

            <div className="space-y-3 text-center">
              <p className="font-display text-sm font-bold uppercase tracking-[0.35em] text-learn">FORGE</p>
              <h2 className="font-display text-5xl font-extrabold tracking-tight">{certificate.recipient_name}</h2>
              <p className="mx-auto max-w-3xl text-lg text-sidebar-muted">
                successfully completed the apprenticeship program with a final grade of {certificate.final_grade}.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-4">
              <div className="rounded-2xl border border-white/15 bg-white/5 p-4">
                <p className="text-xs uppercase text-sidebar-muted">Completed</p>
                <p className="mt-2 text-lg font-semibold">{new Date(certificate.issued_at).toLocaleDateString()}</p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/5 p-4">
                <p className="text-xs uppercase text-sidebar-muted">Projects</p>
                <p className="mt-2 text-lg font-semibold">{certificate.projects_completed}/{certificate.program?.total_projects || certificate.projects_completed}</p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/5 p-4">
                <p className="text-xs uppercase text-sidebar-muted">Quality</p>
                <p className="mt-2 text-lg font-semibold">{certificate.avg_code_quality_score}</p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/5 p-4">
                <p className="text-xs uppercase text-sidebar-muted">Grade</p>
                <p className="mt-2 text-lg font-semibold">{certificate.final_grade}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap gap-3">
          {certificate.pdf_url ? (
            <Button asChild className="rounded-full bg-ink text-ink-foreground" onClick={() => tracker.track("certificate_downloaded", { code })}>
              <a href={certificate.pdf_url} target="_blank" rel="noopener noreferrer">
                <Download className="mr-2 h-4 w-4" />
                Download PDF
              </a>
            </Button>
          ) : null}
          <Button variant="outline" className="rounded-full" onClick={shareOnLinkedIn}>
            <Share2 className="mr-2 h-4 w-4" />
            Share on LinkedIn
          </Button>
        </div>

        <Card>
          <CardContent className="space-y-2 p-6 text-sm">
            <p className="font-medium">Suggested LinkedIn copy</p>
            <pre className="whitespace-pre-wrap rounded-xl bg-muted p-4 text-xs">{shareText}</pre>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
