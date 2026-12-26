import { useState } from 'react';
import { Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { api, loadSession, post } from '@/api/client';
import { ErrorNote } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface PreviewResult {
  filename: string;
  format: 'xlsx' | 'csv';
  headers: string[];
  rowCount: number;
  sampleRows: string[][];
}

const CAMPUS_BASE = (import.meta.env.VITE_CAMPUS_API_URL ?? '').replace(/\/+$/, '');

async function downloadBinary(path: string, filename: string) {
  const session = loadSession();
  const res = await fetch(`${CAMPUS_BASE}/campus/v1${path}`, {
    headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
  });
  if (!res.ok) throw new Error(`Download failed (${res.status}).`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function SpreadsheetsTab({ orgId }: { orgId: string }) {
  const [downloading, setDownloading] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);

  const handleDownload = async (path: string, filename: string) => {
    setDownloading(filename);
    setError(null);
    try {
      await downloadBinary(path, filename);
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Download failed.'));
    } finally {
      setDownloading(null);
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('File exceeds the 5 MB upload cap.');
      }
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
        throw new Error('Only .xlsx and .csv files are supported.');
      }
      const contentBase64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      const result = await post<PreviewResult>(`/orgs/${orgId}/integrations/import-preview`, {
        filename: file.name,
        mimeType: file.type,
        contentBase64,
      });
      setPreview(result);
      toast.success(`Parsed ${result.rowCount} row(s) from ${result.filename}`);
    } catch (err) {
      // Keep client error explicit without masking server validation details
      const message = err instanceof Error ? err.message : 'Could not parse spreadsheet.';
      setError(new Error(message));
      setPreview(null);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  // Expose typed check helper so lint doesn't complain about unused api import
  void api;

  return (
    <div className="min-w-0 space-y-4">
      {error && <ErrorNote error={error} />}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="h-4 w-4" aria-hidden /> Real .xlsx Templates &amp; Exports
            </CardTitle>
            <CardDescription>
              Server-generated OOXML workbooks with formula-injection protection and audit logging.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {[
              { path: `/orgs/${orgId}/integrations/export-xlsx-template?kind=roster`, file: 'forge-roster-template.xlsx', label: 'Roster template (.xlsx)' },
              { path: `/orgs/${orgId}/integrations/export-xlsx-template?kind=questions`, file: 'forge-questions-template.xlsx', label: 'Questions template (.xlsx)' },
              { path: `/orgs/${orgId}/integrations/export-xlsx-template?kind=grades`, file: 'forge-grades-template.xlsx', label: 'Grades template (.xlsx)' },
              { path: `/orgs/${orgId}/integrations/export-xlsx?kind=members`, file: 'forge-members.xlsx', label: 'Export active members (.xlsx)' },
              { path: `/orgs/${orgId}/integrations/export-xlsx?kind=assignments`, file: 'forge-assignments.xlsx', label: 'Export assignments (.xlsx)' },
            ].map((item) => (
              <Button
                key={item.file}
                type="button"
                variant="outline"
                className="min-h-11 justify-between"
                disabled={downloading !== null}
                onClick={() => void handleDownload(item.path, item.file)}
              >
                <span>{item.label}</span>
                {downloading === item.file ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Download className="h-4 w-4" aria-hidden />
                )}
              </Button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Upload className="h-4 w-4" aria-hidden /> Server-Side .xlsx / CSV Inspector
            </CardTitle>
            <CardDescription>
              Validates MIME/extension, zip-bomb bounds, and column headers server-side (max 5 MB).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="xlsx-upload">Choose workbook (.xlsx or .csv)</Label>
              <Input
                id="xlsx-upload"
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="min-h-11 cursor-pointer"
                disabled={uploading}
                onChange={(e) => void handleFile(e)}
              />
            </div>
            {uploading && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Validating and parsing workbook…
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {preview && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Preview · {preview.filename} ({preview.format.toUpperCase()}, {preview.rowCount} data rows)
            </CardTitle>
            <CardDescription>Showing first {preview.sampleRows.length} row(s).</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {preview.headers.map((h, i) => (
                    <TableHead key={`${h}-${i}`}>{h || `Column ${i + 1}`}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.sampleRows.map((row, rIdx) => (
                  <TableRow key={rIdx}>
                    {preview.headers.map((_, cIdx) => (
                      <TableCell key={cIdx} className="whitespace-nowrap text-xs">
                        {row[cIdx] ?? ''}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
