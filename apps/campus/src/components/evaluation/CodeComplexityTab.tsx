import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { Stat } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SELECT_CLS } from './EvalPrimitives';
import type { ComplexityResponse } from './types';

export function CodeComplexityTab({ orgId }: { orgId: string }) {
  const [language, setLanguage] = useState('javascript');
  const [code, setCode] = useState('');
  const [result, setResult] = useState<ComplexityResponse | null>(null);

  const analyzeMutation = useMutation({
    mutationFn: () =>
      api<ComplexityResponse>(`/orgs/${orgId}/evaluation/code-complexity`, {
        method: 'POST',
        body: JSON.stringify({ code, language }),
      }),
    onSuccess: (res) => setResult(res),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          Static Code Complexity Estimator
          <Badge variant="warning">Heuristic only</Badge>
        </CardTitle>
        <CardDescription>
          Computes LOC, branching count, cyclomatic complexity, nesting depth, and an approximate Big-O label via static text scanning (no code execution or <code className="text-xs">eval</code>).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="cx-lang">Language</Label>
            <select id="cx-lang" className={SELECT_CLS} value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="javascript">JavaScript</option>
              <option value="typescript">TypeScript</option>
              <option value="python">Python</option>
              <option value="java">Java</option>
              <option value="cpp">C++</option>
              <option value="c">C</option>
              <option value="go">Go</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              className="min-h-11 w-full sm:w-auto"
              disabled={!code.trim() || analyzeMutation.isPending}
              onClick={() => analyzeMutation.mutate()}
            >
              {analyzeMutation.isPending ? 'Analyzing…' : 'Estimate complexity'}
            </Button>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cx-code">Submission code</Label>
          <Textarea
            id="cx-code"
            rows={10}
            className="font-mono text-xs"
            placeholder="Paste student code to inspect structural complexity…"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>

        {result && (
          <div className="space-y-3 border-t pt-4">
            <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-foreground">
              {result.disclaimer}
            </p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Cyclomatic complexity" value={result.cyclomaticComplexity} hint={`${result.branchCount} branches, ${result.loopCount} loops`} />
              <Stat label="Max loop nesting" value={result.maxLoopNestingDepth} hint={`Overall depth ${result.maxNestingDepth}`} />
              <Stat label="Estimated Big-O" value={<span className="text-base">{result.estimatedBigO}</span>} hint={result.estimatedSpaceHeuristic} />
              <Stat label="Lines of code" value={result.loc} hint={`${result.commentLines} comment, ${result.blankLines} blank`} />
            </div>
            {result.warnings.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
