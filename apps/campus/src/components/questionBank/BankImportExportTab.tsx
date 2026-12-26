import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { ApiError, download, post } from '@/api/client';
import { Button } from '@/components/ui/button';
import { readSpreadsheet, SPREADSHEET_ACCEPT } from '@/lib/sheets';

interface BankPreviewResponse {
  summary: { valid: number; invalid: number; duplicates: number; byType: Record<string, number> };
  errors: Array<{ line: number; message: string }>;
  duplicateWarnings: Array<{ line: number; existingId: string; existingBankCode: string | null }>;
  sample: Array<{
    line: number;
    type: string;
    title: string | null;
    body: string;
    difficulty: string | null;
    bloomLevel: string | null;
    marks: number;
    topic: string | null;
  }>;
}

export function BankImportExportTab({
  orgId,
  canAuthor,
  canExport,
  exportQuery,
  onImported,
}: {
  orgId: string;
  canAuthor: boolean;
  canExport: boolean;
  exportQuery: string;
  onImported: () => void;
}) {
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<BankPreviewResponse | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const check = useMutation({
    mutationFn: (text: string) => post<BankPreviewResponse>(`/orgs/${orgId}/question-bank/import/preview`, { csv: text }),
    onSuccess: setPreview,
    onError: (e) => toast.error(e.message),
  });

  const runImport = useMutation({
    mutationFn: () => post<{ imported: number }>(`/orgs/${orgId}/question-bank/import`, { csv }),
    onSuccess: (r) => {
      toast.success(`Imported ${r.imported} questions into the bank`);
      setCsv(null);
      setFileName('');
      setPreview(null);
      if (fileRef.current) fileRef.current.value = '';
      onImported();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Import failed'),
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await readSpreadsheet(file);
      setCsv(text);
      setFileName(file.name);
      setPreview(null);
      check.mutate(text);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4 rounded-lg border bg-card p-5">
        <div className="flex items-start gap-3">
          <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <h2 className="text-base font-semibold">Bulk import (.csv / .xlsx)</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Import up to 500 questions atomically with metadata columns: Title, Instructions, Unit, Chapter, Topic, Subtopic, Difficulty (incl. <code className="rounded bg-secondary px-1">expert</code>), Bloom level, Expected time, Keywords, Solution, Language, Case sensitive, and Max words.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => void download(`/orgs/${orgId}/question-bank/export/template`, 'question-bank-template.csv')}
          >
            <Download className="mr-1.5 h-4 w-4" /> Download template
          </Button>
          {canAuthor && (
            <>
              <Button
                type="button"
                className="min-h-11"
                disabled={check.isPending}
                onClick={() => fileRef.current?.click()}
              >
                <Upload className="mr-1.5 h-4 w-4" /> {fileName ? 'Choose another file' : 'Choose .xlsx or .csv'}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept={SPREADSHEET_ACCEPT}
                className="hidden"
                aria-label="Question bank import spreadsheet"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            </>
          )}
        </div>

        {fileName && <p className="text-xs text-muted-foreground">{fileName}{check.isPending ? ' · validating…' : ''}</p>}

        {preview && (
          <div className="space-y-3 border-t pt-3 text-sm">
            <div className="flex flex-wrap gap-3 tabular">
              <span className="inline-flex items-center gap-1 font-medium text-success">
                <CheckCircle2 className="h-4 w-4" /> {preview.summary.valid} ready
              </span>
              {preview.summary.invalid > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-destructive">
                  <AlertTriangle className="h-4 w-4" /> {preview.summary.invalid} to fix
                </span>
              )}
              {preview.summary.duplicates > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-warning">
                  <AlertTriangle className="h-4 w-4" /> {preview.summary.duplicates} possible duplicate{preview.summary.duplicates === 1 ? '' : 's'}
                </span>
              )}
            </div>

            {preview.errors.length > 0 && (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs">
                <ul className="max-h-40 space-y-1 overflow-y-auto">
                  {preview.errors.map((e, i) => (
                    <li key={`${e.line}-${i}`}><span className="font-mono font-semibold">Line {e.line}:</span> {e.message}</li>
                  ))}
                </ul>
              </div>
            )}

            {preview.duplicateWarnings.length > 0 && (
              <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
                <p className="mb-1 font-medium">Duplicate warnings (review before importing):</p>
                <ul className="space-y-0.5">
                  {preview.duplicateWarnings.slice(0, 8).map((w) => (
                    <li key={w.line}>Line {w.line} matches <span className="font-mono">{w.existingBankCode ?? w.existingId}</span></li>
                  ))}
                </ul>
              </div>
            )}

            {preview.sample.length > 0 && (
              <ul className="space-y-1.5">
                {preview.sample.map((s) => (
                  <li key={s.line} className="rounded-md border px-3 py-2 text-xs">
                    <p className="font-medium">{s.title ? `${s.title} — ` : ''}{s.body}</p>
                    <p className="text-muted-foreground tabular">
                      {s.type.toUpperCase()} · {s.marks} marks
                      {s.difficulty ? ` · ${s.difficulty}` : ''}
                      {s.bloomLevel ? ` · ${s.bloomLevel}` : ''}
                      {s.topic ? ` · ${s.topic}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <Button
              type="button"
              className="min-h-11"
              disabled={!preview || preview.errors.length > 0 || preview.summary.valid === 0 || runImport.isPending}
              onClick={() => runImport.mutate()}
            >
              {runImport.isPending ? 'Importing…' : `Import ${preview.summary.valid} questions`}
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-4 rounded-lg border bg-card p-5">
        <div className="flex items-start gap-3">
          <Download className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <h2 className="text-base font-semibold">Export filtered bank (CSV)</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Downloads matching questions with all metadata columns and spreadsheet formula-injection protection. Every export is logged in the college activity log.
            </p>
          </div>
        </div>
        {canExport ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() =>
              void download(
                `/orgs/${orgId}/question-bank/export${exportQuery ? `?${exportQuery}` : ''}`,
                'question-bank.csv'
              ).catch((e: Error) => toast.error(e.message))
            }
          >
            <Download className="mr-1.5 h-4 w-4" /> Export current results to CSV
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">You do not have permission to export questions.</p>
        )}
      </div>
    </div>
  );
}
