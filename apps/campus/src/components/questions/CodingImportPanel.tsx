import { useState, type ChangeEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Download, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { download, post } from '@/api/client';
import { ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface CodingImportResponse {
  dryRun: boolean;
  count: number;
  preview?: Array<{
    line: number;
    title: string | null;
    marks: number;
    difficulty: string | null;
    languages: string[];
    sampleCount: number;
    hiddenCount: number;
  }>;
  imported?: Array<{
    id: string;
    bankCode: string | null;
    title: string | null;
    testCaseCount: number;
  }>;
}

export function CodingImportPanel({ orgId, canAuthor }: { orgId: string; canAuthor: boolean }) {
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<CodingImportResponse | null>(null);

  const importMutation = useMutation({
    mutationFn: (dryRun: boolean) =>
      post<CodingImportResponse>(`/orgs/${orgId}/question-types/coding-import`, { csv, dryRun }),
    onSuccess: (data) => {
      setResult(data);
      if (data.dryRun) toast.success(`Validated ${data.count} coding question(s).`);
      else toast.success(`Imported ${data.count} coding question(s) into question bank as drafts.`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsv(text);
    setResult(null);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-base">Bulk Coding Question CSV Import</CardTitle>
          <CardDescription>
            Import coding problems with starter code (JS/Python/Java/C++) plus sample &amp; hidden JSON test cases.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0"
          onClick={() => download(`/orgs/${orgId}/question-types/coding-import/template`, 'coding-questions-template.csv')}
          disabled={!canAuthor}
        >
          <Download className="mr-1.5 h-4 w-4" /> Download template
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="coding-csv-file">Upload CSV file</Label>
          <input
            id="coding-csv-file"
            type="file"
            accept=".csv,text/csv"
            onChange={handleFile}
            disabled={!canAuthor}
            className="block min-h-11 w-full rounded-md border bg-background px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-secondary file:px-3 file:py-1 file:text-xs file:font-medium"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="coding-csv-text">Or paste CSV contents</Label>
          <Textarea
            id="coding-csv-text"
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setResult(null);
            }}
            rows={8}
            className="font-mono text-xs"
            placeholder="title,question,marks,difficulty,starter_python,compare,sample_tests_json,hidden_tests_json"
            disabled={!canAuthor}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => importMutation.mutate(true)}
            disabled={!canAuthor || !csv.trim() || importMutation.isPending}
          >
            {importMutation.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
            Validate (Dry Run)
          </Button>
          <Button
            type="button"
            className="min-h-11"
            onClick={() => importMutation.mutate(false)}
            disabled={!canAuthor || !csv.trim() || importMutation.isPending}
          >
            {importMutation.isPending ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-1.5 h-4 w-4" />
            )}
            Import Questions
          </Button>
        </div>

        {!canAuthor && (
          <p className="text-xs text-muted-foreground">
            Requires content.create or assessments.create permission to import coding questions.
          </p>
        )}

        {importMutation.error && <ErrorNote error={importMutation.error} />}

        {result?.preview && (
          <div className="space-y-2 rounded-lg border bg-secondary/40 p-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Ready to import {result.count} coding question(s)
            </div>
            <div className="space-y-1.5">
              {result.preview.map((row) => (
                <div key={row.line} className="flex flex-wrap items-center justify-between gap-2 rounded border bg-card px-3 py-2 text-xs">
                  <span className="font-medium">
                    Line {row.line}: {row.title || 'Untitled problem'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline">{row.marks} marks</Badge>
                    <Badge variant="secondary">{row.languages.join(', ')}</Badge>
                    <Badge variant="outline">
                      {row.sampleCount} sample / {row.hiddenCount} hidden
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {result?.imported && (
          <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Imported {result.count} coding question(s) as drafts
            </div>
            <div className="space-y-1.5">
              {result.imported.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded border bg-card px-3 py-2 text-xs">
                  <span className="font-medium">
                    {item.bankCode ? `${item.bankCode} — ` : ''}
                    {item.title || 'Untitled coding problem'}
                  </span>
                  <Badge variant="secondary">{item.testCaseCount} test case(s)</Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
