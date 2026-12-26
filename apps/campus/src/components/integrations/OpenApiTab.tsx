import { useQuery } from '@tanstack/react-query';
import { Copy, Download } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface OpenApiDoc {
  openapi: string;
  info: { title: string; version: string; description: string };
  paths: Record<string, Record<string, { summary?: string; tags?: string[] }>>;
}

export function OpenApiTab({ orgId }: { orgId: string }) {
  const query = useQuery({
    queryKey: ['integrations-openapi', orgId],
    queryFn: () => api<OpenApiDoc>(`/orgs/${orgId}/integrations/openapi.json`),
  });

  if (query.isLoading) {
    return <div className="h-64 animate-pulse rounded-lg bg-muted" aria-busy="true" aria-label="Loading OpenAPI specification" />;
  }
  if (query.error) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />;

  const doc = query.data!;
  const endpoints = Object.entries(doc.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, meta]) => ({
      path,
      method: method.toUpperCase(),
      summary: meta.summary ?? '',
      tag: meta.tags?.[0] ?? 'Core',
    })),
  );

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: 'forge-campus-openapi-3.1.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-w-0 space-y-4">
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3 sm:flex-row">
          <div className="space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
              {doc.info.title}
              <Badge variant="outline">OpenAPI {doc.openapi}</Badge>
              <Badge variant="secondary">v{doc.info.version}</Badge>
            </CardTitle>
            <CardDescription className="max-w-2xl">{doc.info.description}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={async () => {
                await navigator.clipboard.writeText(JSON.stringify(doc, null, 2));
                toast.success('OpenAPI JSON copied.');
              }}
            >
              <Copy className="mr-1.5 h-4 w-4" aria-hidden /> Copy JSON
            </Button>
            <Button type="button" className="min-h-11" onClick={downloadJson}>
              <Download className="mr-1.5 h-4 w-4" aria-hidden /> Download spec
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {endpoints.map((ep) => (
            <div
              key={`${ep.method}-${ep.path}`}
              className="flex flex-col gap-1 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {ep.method}
                  </Badge>
                  <code className="break-all font-mono text-xs">{ep.path}</code>
                </div>
                <p className="text-xs text-muted-foreground">{ep.summary}</p>
              </div>
              <Badge variant="secondary" className="w-fit shrink-0 text-[11px]">
                {ep.tag}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
