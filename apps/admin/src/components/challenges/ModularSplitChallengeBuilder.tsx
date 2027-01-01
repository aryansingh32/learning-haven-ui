import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, FilePlus2, Plus, Trash2 } from 'lucide-react';

export interface ModularWorkspaceConfig {
  unit_label?: string;
  show_notes_tab?: boolean;
  show_short_docs_tab?: boolean;
  show_contract_tab?: boolean;
  show_hints_tab?: boolean;
  show_tutorial_tab?: boolean;
  allow_solution_reveal?: boolean;
  show_mac_controls?: boolean;
  submit_label?: string;
}

export interface ModularLessonSpec {
  id: string;
  lesson_number: number;
  title: string;
  topic_tag?: string;
  language: string;
  doc_md: string;
  assignment_md?: string;
  short_docs_md?: string;
  contract_md?: string;
  tutorial_md?: string;
  hints?: string[];
  starter_files: Record<string, string>;
  solution_files?: Record<string, string>;
  evaluation?: Record<string, any>;
}

export interface ModularChallengeValue {
  language?: string;
  workspace_config?: ModularWorkspaceConfig;
  lessons?: ModularLessonSpec[];
  short_docs_md?: string;
  tutorial_md?: string;
}

interface ModularSplitChallengeBuilderProps {
  value: ModularChallengeValue;
  onChange: (next: ModularChallengeValue) => void;
  defaultLanguage?: string;
  scopeLabel?: string;
}

const DEFAULT_EXT_FOR_LANG: Record<string, string> = {
  python: 'main.py',
  javascript: 'main.js',
  typescript: 'main.ts',
  java: 'Solution.java',
  go: 'main.go',
  html: 'index.html',
  css: 'styles.css',
  sql: 'query.sql',
};

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function FileMapEditor({
  label,
  files,
  defaultFilename,
  onChange,
}: {
  label: string;
  files: Record<string, string>;
  defaultFilename: string;
  onChange: (next: Record<string, string>) => void;
}) {
  const [newFileName, setNewFileName] = useState('');
  const entries = Object.entries(files || {});
  const keys = entries.length > 0 ? entries : [[defaultFilename, '']];

  const handleAddFile = () => {
    const trimmed = newFileName.trim();
    if (!trimmed) return;
    onChange({ ...(files || {}), [trimmed]: files?.[trimmed] ?? '' });
    setNewFileName('');
  };

  return (
    <div className="space-y-2 rounded-lg border border-border/60 bg-background/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs font-semibold">{label}</Label>
        <div className="flex items-center gap-1.5">
          <Input
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            placeholder="e.g. helper.py"
            className="h-7 w-32 text-xs font-mono"
          />
          <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={handleAddFile}>
            <FilePlus2 className="mr-1 h-3 w-3" /> Add File
          </Button>
        </div>
      </div>

      {keys.map(([fname, content]) => (
        <div key={fname} className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-muted-foreground">{fname}</span>
            {Object.keys(files || {}).length > 1 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-6 px-1.5 text-destructive"
                onClick={() => {
                  const copy = { ...(files || {}) };
                  delete copy[fname];
                  onChange(copy);
                }}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            )}
          </div>
          <Textarea
            value={content}
            onChange={(e) => onChange({ ...(files || {}), [fname]: e.target.value })}
            rows={4}
            className="font-mono text-xs"
          />
        </div>
      ))}
    </div>
  );
}

export function ModularSplitChallengeBuilder({
  value,
  onChange,
  defaultLanguage = 'typescript',
  scopeLabel = 'Challenge',
}: ModularSplitChallengeBuilderProps) {
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const wsCfg = value.workspace_config || {};
  const lessons = Array.isArray(value.lessons) ? value.lessons : [];
  const unitLabel = wsCfg.unit_label || 'Chapter';

  const patchConfig = (patch: Partial<ModularWorkspaceConfig>) => {
    onChange({
      ...value,
      workspace_config: {
        ...wsCfg,
        ...patch,
      },
    });
  };

  const updateLessons = (nextLessons: ModularLessonSpec[]) => {
    const renumbered = nextLessons.map((les, idx) => ({
      ...les,
      lesson_number: idx + 1,
    }));
    onChange({ ...value, lessons: renumbered });
  };

  const addLesson = () => {
    const nextNum = lessons.length + 1;
    const lang = value.language || defaultLanguage || 'typescript';
    const entry = DEFAULT_EXT_FOR_LANG[lang] || 'main.txt';
    const newId = `${slugifyId(scopeLabel) || 'unit'}-${Date.now().toString(36)}-${nextNum}`;
    const next: ModularLessonSpec = {
      id: newId,
      lesson_number: nextNum,
      title: `${unitLabel} ${nextNum}`,
      topic_tag: '',
      language: lang,
      doc_md: `### ${unitLabel} ${nextNum}\n\nExplain the goal in simple steps here.`,
      assignment_md: '',
      short_docs_md: '',
      tutorial_md: '',
      hints: [],
      starter_files: { [entry]: `// Start ${unitLabel} ${nextNum}\n` },
      solution_files: {},
    };
    setExpandedMap((prev) => ({ ...prev, [newId]: true }));
    updateLessons([...lessons, next]);
  };

  const patchLesson = (idx: number, patch: Partial<ModularLessonSpec>) => {
    const next = lessons.map((les, i) => (i === idx ? { ...les, ...patch } : les));
    updateLessons(next);
  };

  const moveLesson = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= lessons.length) return;
    const copy = [...lessons];
    const [picked] = copy.splice(idx, 1);
    copy.splice(target, 0, picked);
    updateLessons(copy);
  };

  const duplicateLesson = (idx: number) => {
    const src = lessons[idx];
    const dupId = `${src.id}-copy-${Date.now().toString(36)}`;
    const clone: ModularLessonSpec = {
      ...JSON.parse(JSON.stringify(src)),
      id: dupId,
      title: `${src.title} (Copy)`,
    };
    setExpandedMap((prev) => ({ ...prev, [dupId]: true }));
    const copy = [...lessons];
    copy.splice(idx + 1, 0, clone);
    updateLessons(copy);
  };

  return (
    <div className="space-y-4 rounded-xl border border-border/80 bg-card/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">
            Modular Boot.dev Split IDE Controls &amp; Multi-Chapter Builder
          </p>
          <p className="text-xs text-muted-foreground">
            Customize tabs, Mac controls, and add multiple chapters/lessons inside this {scopeLabel.toLowerCase()}.
          </p>
        </div>
        <Badge variant="outline">
          {lessons.length} {unitLabel.toLowerCase()}(s)
        </Badge>
      </div>

      {/* Modular Workspace Toggles */}
      <div className="grid gap-3 rounded-lg border border-border/60 bg-background/50 p-3 md:grid-cols-3">
        <div className="space-y-1">
          <Label className="text-xs">Multi-Part Unit Label</Label>
          <select
            className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
            value={wsCfg.unit_label || 'Chapter'}
            onChange={(e) => patchConfig({ unit_label: e.target.value })}
          >
            <option value="Chapter">Chapter (Boot.dev Chapters)</option>
            <option value="Lesson">Lesson</option>
            <option value="Part">Part</option>
            <option value="Step">Step</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Submit Button Label (optional)</Label>
          <Input
            className="h-8 text-xs"
            value={wsCfg.submit_label || ''}
            onChange={(e) => patchConfig({ submit_label: e.target.value || undefined })}
            placeholder="Submit"
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-4 text-xs">
          {(
            [
              ['show_mac_controls', 'Mac Controls', true],
              ['show_notes_tab', 'Notes Tab', true],
              ['show_short_docs_tab', 'Short Docs', true],
              ['show_contract_tab', 'Contract', true],
              ['show_hints_tab', 'Hints', true],
              ['show_tutorial_tab', 'Tutorial', true],
              ['allow_solution_reveal', 'Solution Diff', true],
            ] as const
          ).map(([key, text, def]) => (
            <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={wsCfg[key] ?? def}
                onChange={(e) => patchConfig({ [key]: e.target.checked })}
              />
              <span>{text}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Multi-Chapter / Lesson Repeater */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Multi-{unitLabel} Content ({lessons.length})
          </Label>
          <Button type="button" size="sm" variant="outline" onClick={addLesson}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add {unitLabel}
          </Button>
        </div>

        {lessons.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
            Single-part split challenge active. Click <strong>Add {unitLabel}</strong> to split this challenge into multiple Boot.dev {unitLabel.toLowerCase()}s with separate docs, code, and test cases.
          </p>
        ) : (
          <div className="space-y-2.5">
            {lessons.map((les, idx) => {
              const isOpen = expandedMap[les.id] ?? idx === 0;
              const lang = les.language || value.language || defaultLanguage || 'typescript';
              const defFile = DEFAULT_EXT_FOR_LANG[lang] || 'main.txt';
              const evalMode = les.evaluation?.mode || 'none';

              return (
                <div key={les.id} className="rounded-lg border border-border bg-background/70">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border/50">
                    <button
                      type="button"
                      className="flex items-center gap-2 text-left text-sm font-semibold min-w-0"
                      onClick={() => setExpandedMap((prev) => ({ ...prev, [les.id]: !isOpen }))}
                    >
                      {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                      <span className="truncate">
                        {unitLabel} {idx + 1}: {les.title || 'Untitled'}
                      </span>
                      <Badge variant="secondary" className="text-[10px] font-mono">
                        {lang}
                      </Badge>
                    </button>
                    <div className="flex items-center gap-1">
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={idx === 0} onClick={() => moveLesson(idx, -1)} title="Move up">
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" disabled={idx === lessons.length - 1} onClick={() => moveLesson(idx, 1)} title="Move down">
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => duplicateLesson(idx)} title="Duplicate">
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        onClick={() => updateLessons(lessons.filter((_, i) => i !== idx))}
                        title="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="space-y-3 p-3">
                      <div className="grid gap-2.5 md:grid-cols-4">
                        <div className="space-y-1">
                          <Label className="text-xs">ID</Label>
                          <Input
                            className="h-8 text-xs font-mono"
                            value={les.id}
                            onChange={(e) => patchLesson(idx, { id: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1 md:col-span-2">
                          <Label className="text-xs">{unitLabel} Title</Label>
                          <Input
                            className="h-8 text-xs"
                            value={les.title}
                            onChange={(e) => patchLesson(idx, { title: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Language</Label>
                          <select
                            className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                            value={lang}
                            onChange={(e) => patchLesson(idx, { language: e.target.value })}
                          >
                            {['python', 'javascript', 'typescript', 'java', 'go', 'html', 'css', 'sql'].map((l) => (
                              <option key={l} value={l}>
                                {l}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="space-y-1">
                          <Label className="text-xs">Challenge Study &amp; Concept Docs (Markdown)</Label>
                          <Textarea
                            rows={4}
                            className="text-xs"
                            value={les.doc_md}
                            onChange={(e) => patchLesson(idx, { doc_md: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Mission / Task Prompt (Markdown)</Label>
                          <Textarea
                            rows={4}
                            className="text-xs"
                            value={les.assignment_md || ''}
                            onChange={(e) => patchLesson(idx, { assignment_md: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-3">
                        <div className="space-y-1">
                          <Label className="text-xs">Short Docs Tab (optional)</Label>
                          <Textarea
                            rows={3}
                            className="text-xs"
                            value={les.short_docs_md || ''}
                            onChange={(e) => patchLesson(idx, { short_docs_md: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Tutorial Tab (optional)</Label>
                          <Textarea
                            rows={3}
                            className="text-xs"
                            value={les.tutorial_md || ''}
                            onChange={(e) => patchLesson(idx, { tutorial_md: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Hints (one per line)</Label>
                          <Textarea
                            rows={3}
                            className="text-xs"
                            value={Array.isArray(les.hints) ? les.hints.join('\n') : ''}
                            onChange={(e) =>
                              patchLesson(idx, {
                                hints: e.target.value.split('\n').filter((line) => line.trim().length > 0),
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        <FileMapEditor
                          label="Starter Files"
                          files={les.starter_files || {}}
                          defaultFilename={defFile}
                          onChange={(starter_files) => patchLesson(idx, { starter_files })}
                        />
                        <FileMapEditor
                          label="Solution Files (for Diff Reveal)"
                          files={les.solution_files || {}}
                          defaultFilename={defFile}
                          onChange={(solution_files) => patchLesson(idx, { solution_files })}
                        />
                      </div>

                      <div className="space-y-2 rounded-lg border border-border/60 bg-card/50 p-3">
                        <div className="grid gap-2.5 md:grid-cols-3 items-end">
                          <div className="space-y-1">
                            <Label className="text-xs">Sandbox Evaluation Mode</Label>
                            <select
                              className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                              value={evalMode}
                              onChange={(e) => {
                                const mode = e.target.value;
                                if (mode === 'none') {
                                  patchLesson(idx, { evaluation: undefined });
                                } else {
                                  patchLesson(idx, {
                                    evaluation: {
                                      ...(les.evaluation || {}),
                                      mode,
                                      language: lang,
                                      entry_file: les.evaluation?.entry_file || defFile,
                                    },
                                  });
                                }
                              }}
                            >
                              <option value="none">None / Stage default</option>
                              <option value="stdout">Stdout Check (stdout)</option>
                              <option value="function_tests">Function Unit Tests (function_tests)</option>
                            </select>
                          </div>
                          {evalMode !== 'none' && (
                            <div className="space-y-1">
                              <Label className="text-xs">Entry File</Label>
                              <Input
                                className="h-8 text-xs font-mono"
                                value={les.evaluation?.entry_file || defFile}
                                onChange={(e) =>
                                  patchLesson(idx, {
                                    evaluation: { ...les.evaluation, entry_file: e.target.value },
                                  })
                                }
                              />
                            </div>
                          )}
                          {evalMode === 'function_tests' && (
                            <div className="space-y-1">
                              <Label className="text-xs">Function Name (`fn_name`)</Label>
                              <Input
                                className="h-8 text-xs font-mono"
                                value={les.evaluation?.fn_name || ''}
                                onChange={(e) =>
                                  patchLesson(idx, {
                                    evaluation: { ...les.evaluation, fn_name: e.target.value },
                                  })
                                }
                              />
                            </div>
                          )}
                        </div>

                        {evalMode === 'stdout' && (
                          <div className="space-y-1">
                            <Label className="text-xs">Expected Stdout</Label>
                            <Textarea
                              rows={2}
                              className="font-mono text-xs"
                              value={les.evaluation?.expected_stdout || ''}
                              onChange={(e) =>
                                patchLesson(idx, {
                                  evaluation: { ...les.evaluation, expected_stdout: e.target.value },
                                })
                              }
                            />
                          </div>
                        )}

                        {evalMode === 'function_tests' && (
                          <div className="grid gap-2 md:grid-cols-2">
                            <div className="space-y-1">
                              <Label className="text-xs">Visible Run Cases (JSON array)</Label>
                              <Textarea
                                rows={3}
                                className="font-mono text-xs"
                                defaultValue={JSON.stringify(les.evaluation?.run_cases || [], null, 2)}
                                onBlur={(e) => {
                                  try {
                                    const parsed = JSON.parse(e.target.value || '[]');
                                    if (Array.isArray(parsed)) {
                                      patchLesson(idx, {
                                        evaluation: { ...les.evaluation, run_cases: parsed },
                                      });
                                    }
                                  } catch {
                                    /* ignore invalid intermediate edit */
                                  }
                                }}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs">Hidden Submit Cases (JSON array)</Label>
                              <Textarea
                                rows={3}
                                className="font-mono text-xs"
                                defaultValue={JSON.stringify(les.evaluation?.submit_cases || [], null, 2)}
                                onBlur={(e) => {
                                  try {
                                    const parsed = JSON.parse(e.target.value || '[]');
                                    if (Array.isArray(parsed)) {
                                      patchLesson(idx, {
                                        evaluation: { ...les.evaluation, submit_cases: parsed },
                                      });
                                    }
                                  } catch {
                                    /* ignore invalid intermediate edit */
                                  }
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
