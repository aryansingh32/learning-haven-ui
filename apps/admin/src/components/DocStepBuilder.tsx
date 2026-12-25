import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Badge } from '@/components/ui/badge';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Code2,
  FileJson,
  FileText,
  Image as ImageIcon,
  MessageSquareQuote,
  Trash2,
} from 'lucide-react';

export type DocAnimationMode = 'none' | 'fade' | 'slide' | 'stagger';
export type DocRunnerLang = 'javascript' | 'html' | 'css' | 'svg' | 'python' | 'java' | 'sql' | 'text';
export type DocCalloutTone = 'tip' | 'note' | 'warning' | 'key';
export type DocImageWidth = 'full' | 'wide' | 'center';

export type DocConfig = {
  summary?: string;
  label?: string;
  show_toc?: boolean;
  show_font_controls?: boolean;
  show_reading_time?: boolean;
  show_key_terms?: boolean;
  allow_markdown_try_it?: boolean;
  animation?: DocAnimationMode;
};

export type DocBlock =
  | { id: string; type: 'markdown'; content: string }
  | { id: string; type: 'image'; url: string; alt: string; caption?: string; width?: DocImageWidth }
  | {
      id: string;
      type: 'code_runner';
      title?: string;
      language: DocRunnerLang;
      code: string;
      expected_output?: string;
      hint?: string;
      runnable?: boolean;
      default_open?: boolean;
    }
  | { id: string; type: 'callout'; tone: DocCalloutTone; title?: string; body: string };

type DocContentShape = Record<string, unknown> & {
  doc_md?: string;
  doc_config?: DocConfig;
  doc_blocks?: DocBlock[];
};

const BLOCK_META = {
  markdown: { label: 'Markdown', Icon: FileText },
  image: { label: 'Image', Icon: ImageIcon },
  code_runner: { label: 'Code runner', Icon: Code2 },
  callout: { label: 'Callout', Icon: MessageSquareQuote },
} as const;

const RUNNABLE_LANGS = new Set<DocRunnerLang>(['javascript', 'html', 'css', 'svg']);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function safeParse(json: string): { ok: true; data: DocContentShape } | { ok: false } {
  try {
    const parsed = JSON.parse(json || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, data: parsed as DocContentShape };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

export function DocStepBuilder({
  contentJson,
  onChange,
}: {
  contentJson: string;
  onChange: (nextJson: string) => void;
}) {
  const [rawOpen, setRawOpen] = useState(false);
  const [legacyOpen, setLegacyOpen] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const parsed = useMemo(() => safeParse(contentJson), [contentJson]);

  if (!parsed.ok) {
    return (
      <div className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
        <p className="text-sm font-medium text-destructive">
          Step Content JSON is invalid. Fix the JSON below to reopen the visual Deep Dive builder.
        </p>
        <Textarea
          value={contentJson}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-[180px] font-mono text-xs"
        />
      </div>
    );
  }

  const content = parsed.data;
  const config: DocConfig = content.doc_config && typeof content.doc_config === 'object' ? content.doc_config : {};
  const blocks: DocBlock[] = Array.isArray(content.doc_blocks) ? content.doc_blocks : [];
  const docMd = typeof content.doc_md === 'string' ? content.doc_md : '';

  const commit = (patch: Partial<DocContentShape>) => {
    const next: DocContentShape = { ...content, ...patch };
    onChange(JSON.stringify(next, null, 2));
  };

  const updateConfig = (patch: Partial<DocConfig>) => {
    commit({ doc_config: { ...config, ...patch } });
  };

  const updateBlock = (index: number, nextBlock: DocBlock) => {
    const next = blocks.map((b, i) => (i === index ? nextBlock : b));
    commit({ doc_blocks: next });
  };

  const addBlock = (type: DocBlock['type']) => {
    let created: DocBlock;
    if (type === 'markdown') {
      created = { id: makeId('md'), type: 'markdown', content: '## Section heading\n\nExplain the concept clearly here.' };
    } else if (type === 'image') {
      created = { id: makeId('img'), type: 'image', url: '', alt: '', caption: '', width: 'wide' };
    } else if (type === 'code_runner') {
      created = {
        id: makeId('run'),
        type: 'code_runner',
        title: 'Try it: Example',
        language: 'javascript',
        code: '// Edit and run locally\nconsole.log("Hello, Forge!");',
        expected_output: 'Hello, Forge!',
        hint: '',
        runnable: true,
        default_open: false,
      };
    } else {
      created = { id: makeId('note'), type: 'callout', tone: 'tip', title: 'Tip', body: '' };
    }
    commit({ doc_blocks: [...blocks, created] });
  };

  const removeBlock = (index: number) => {
    commit({ doc_blocks: blocks.filter((_, i) => i !== index) });
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[target]] = [next[target], next[index]];
    commit({ doc_blocks: next });
  };

  return (
    <div className="space-y-4 rounded-xl border bg-muted/25 p-4">
      {/* Study guide toolbar & animation settings */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Deep Dive study guide settings</h4>
          <Badge variant="outline">{blocks.length} custom block{blocks.length === 1 ? '' : 's'}</Badge>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Sticky bar label</Label>
            <Input
              value={config.label || ''}
              placeholder="Study guide"
              onChange={(e) => updateConfig({ label: e.target.value || undefined })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Block reveal animation</Label>
            <Select
              value={config.animation || 'none'}
              onValueChange={(value) => updateConfig({ animation: value as DocAnimationMode })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None (instant, default)</SelectItem>
                <SelectItem value="fade">Fade in on scroll</SelectItem>
                <SelectItem value="slide">Subtle slide up</SelectItem>
                <SelectItem value="stagger">Staggered entrance</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label className="text-xs">Short summary (shown under sticky bar)</Label>
            <Textarea
              value={config.summary || ''}
              placeholder="Optional 1–2 sentence overview of what learners will master in this guide."
              onChange={(e) => updateConfig({ summary: e.target.value || undefined })}
              className="min-h-[64px]"
            />
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 pt-1">
          {([
            { key: 'show_toc', label: 'On this page TOC' },
            { key: 'show_font_controls', label: 'Text size (A-/A/A+)' },
            { key: 'show_reading_time', label: 'Reading time' },
            { key: 'show_key_terms', label: 'Quick syntax chips' },
            { key: 'allow_markdown_try_it', label: 'Try it button on Markdown code' },
          ] as const).map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-xs font-medium cursor-pointer"
            >
              <span>{item.label}</span>
              <Switch
                checked={config[item.key] !== false}
                onCheckedChange={(checked) => updateConfig({ [item.key]: checked })}
              />
            </label>
          ))}
        </div>
      </div>

      {/* Legacy doc_md (kept intact for backwards compatibility with existing chapters) */}
      <Collapsible open={legacyOpen || (blocks.length === 0 && Boolean(docMd))} onOpenChange={setLegacyOpen}>
        <CollapsibleTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="w-full justify-between">
            <span className="flex items-center gap-2 text-xs">
              <FileText className="h-3.5 w-3.5" />
              Intro / legacy Markdown (<code>doc_md</code>) {docMd ? `· ${docMd.length} chars` : '· empty'}
            </span>
            <ChevronDown className={`h-4 w-4 transition-transform ${legacyOpen ? 'rotate-180' : ''}`} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-2">
          <Textarea
            value={docMd}
            onChange={(e) => commit({ doc_md: e.target.value })}
            placeholder="## Overview&#10;&#10;Optional markdown shown before custom blocks..."
            className="min-h-[160px] font-mono text-xs"
          />
        </CollapsibleContent>
      </Collapsible>

      {/* Ordered doc blocks builder */}
      <div className="space-y-3 border-t pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-sm font-semibold">Content blocks (rendered in order)</Label>
          <div className="flex flex-wrap gap-1.5">
            {(['markdown', 'image', 'code_runner', 'callout'] as const).map((type) => {
              const { label, Icon } = BLOCK_META[type];
              return (
                <Button key={type} type="button" size="sm" variant="outline" onClick={() => addBlock(type)}>
                  <Icon className="mr-1.5 h-3.5 w-3.5" /> + {label}
                </Button>
              );
            })}
          </div>
        </div>

        {blocks.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-background/60 p-4 text-center text-xs text-muted-foreground">
            No custom blocks yet. Add Markdown, an Image, a W3Schools-style Code Runner, or a Callout above.
          </div>
        ) : (
          <div className="space-y-3">
            {blocks.map((block, index) => {
              const meta = BLOCK_META[block.type] || BLOCK_META.markdown;
              const Icon = meta.Icon;

              return (
                <div key={block.id || index} className="rounded-xl border bg-background p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="gap-1">
                        <Icon className="h-3 w-3" /> {meta.label}
                      </Badge>
                      <span className="text-xs text-muted-foreground">#{index + 1}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={index === 0}
                        onClick={() => moveBlock(index, -1)}
                        aria-label="Move block up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={index === blocks.length - 1}
                        onClick={() => moveBlock(index, 1)}
                        aria-label="Move block down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => removeBlock(index)}
                        aria-label="Remove block"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </div>

                  {block.type === 'markdown' && (
                    <div className="space-y-1.5">
                      <Textarea
                        value={block.content}
                        onChange={(e) => updateBlock(index, { ...block, content: e.target.value })}
                        placeholder="## Heading&#10;&#10;Write markdown prose, lists, tables, or fenced code blocks..."
                        className="min-h-[140px] font-mono text-xs"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Add <code>no-run</code> after a code fence language (e.g. <code>```js no-run</code>) to hide the Try it yourself button on that block only.
                      </p>
                    </div>
                  )}

                  {block.type === 'image' && (
                    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px] items-start">
                      <div className="space-y-2.5">
                        <div className="space-y-1">
                          <Label className="text-xs">Image URL</Label>
                          <Input
                            value={block.url}
                            placeholder="https://... or data:image/svg+xml;..."
                            onChange={(e) => {
                              setBrokenImages((prev) => ({ ...prev, [block.id]: false }));
                              updateBlock(index, { ...block, url: e.target.value });
                            }}
                          />
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label className="text-xs">Alt text (accessibility)</Label>
                            <Input
                              value={block.alt}
                              placeholder="Diagram showing stack frames"
                              onChange={(e) => updateBlock(index, { ...block, alt: e.target.value })}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Width</Label>
                            <Select
                              value={block.width || 'wide'}
                              onValueChange={(value) => updateBlock(index, { ...block, width: value as DocImageWidth })}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="full">Full width</SelectItem>
                                <SelectItem value="wide">Wide (default)</SelectItem>
                                <SelectItem value="center">Centered compact</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Caption (optional)</Label>
                          <Input
                            value={block.caption || ''}
                            placeholder="Figure 1: How memory frames grow and shrink"
                            onChange={(e) => updateBlock(index, { ...block, caption: e.target.value || undefined })}
                          />
                        </div>
                      </div>
                      <div className="rounded-lg border bg-muted/40 aspect-video flex items-center justify-center overflow-hidden text-xs text-muted-foreground p-2 text-center">
                        {block.url && !brokenImages[block.id] ? (
                          <img
                            src={block.url}
                            alt={block.alt || 'Preview'}
                            onError={() => setBrokenImages((prev) => ({ ...prev, [block.id]: true }))}
                            className="h-full w-full object-contain"
                          />
                        ) : block.url && brokenImages[block.id] ? (
                          <span className="text-destructive">Could not preview URL</span>
                        ) : (
                          <span>Image preview</span>
                        )}
                      </div>
                    </div>
                  )}

                  {block.type === 'code_runner' && (
                    <div className="space-y-3">
                      <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_180px]">
                        <div className="space-y-1">
                          <Label className="text-xs">Title (also shown in &ldquo;On this page&rdquo;)</Label>
                          <Input
                            value={block.title || ''}
                            placeholder="Try it: Array map()"
                            onChange={(e) => updateBlock(index, { ...block, title: e.target.value || undefined })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Language</Label>
                          <Select
                            value={block.language || 'javascript'}
                            onValueChange={(value) => {
                              const lang = value as DocRunnerLang;
                              const supportsRun = RUNNABLE_LANGS.has(lang);
                              updateBlock(index, {
                                ...block,
                                language: lang,
                                runnable: supportsRun ? block.runnable ?? true : false,
                                default_open: supportsRun ? block.default_open : false,
                              });
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="javascript">JavaScript (runnable)</SelectItem>
                              <SelectItem value="html">HTML (runnable)</SelectItem>
                              <SelectItem value="css">CSS (runnable)</SelectItem>
                              <SelectItem value="svg">SVG (runnable)</SelectItem>
                              <SelectItem value="python">Python (read-only)</SelectItem>
                              <SelectItem value="java">Java (read-only)</SelectItem>
                              <SelectItem value="sql">SQL (read-only)</SelectItem>
                              <SelectItem value="text">Plain text (read-only)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Starter code</Label>
                        <Textarea
                          value={block.code}
                          onChange={(e) => updateBlock(index, { ...block, code: e.target.value })}
                          spellCheck={false}
                          className="min-h-[140px] font-mono text-xs"
                        />
                      </div>
                      <div className={block.runnable !== false && RUNNABLE_LANGS.has(block.language || 'javascript') ? 'grid gap-2.5 sm:grid-cols-2' : 'space-y-1'}>
                        {block.runnable !== false && RUNNABLE_LANGS.has(block.language || 'javascript') && (
                          <div className="space-y-1">
                            <Label className="text-xs">Expected output check (optional, JS)</Label>
                            <Input
                              value={block.expected_output || ''}
                              placeholder="e.g. [2, 4, 6]"
                              onChange={(e) => updateBlock(index, { ...block, expected_output: e.target.value || undefined })}
                            />
                          </div>
                        )}
                        <div className="space-y-1">
                          <Label className="text-xs">Hint (optional)</Label>
                          <Input
                            value={block.hint || ''}
                            placeholder="Use .map(x => x * 2)"
                            onChange={(e) => updateBlock(index, { ...block, hint: e.target.value || undefined })}
                          />
                        </div>
                      </div>
                      {RUNNABLE_LANGS.has(block.language || 'javascript') && (
                        <div className="flex flex-wrap gap-3">
                          <label className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer">
                            <Switch
                              checked={block.runnable !== false}
                              onCheckedChange={(checked) =>
                                updateBlock(index, {
                                  ...block,
                                  runnable: checked,
                                  default_open: checked ? block.default_open : false,
                                })
                              }
                            />
                            Show &ldquo;Try it yourself&rdquo; button
                          </label>
                          {block.runnable !== false && (
                            <label className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer">
                              <Switch
                                checked={Boolean(block.default_open)}
                                onCheckedChange={(checked) => updateBlock(index, { ...block, default_open: checked })}
                              />
                              Open sandbox by default
                            </label>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {block.type === 'callout' && (
                    <div className="space-y-2.5">
                      <div className="grid gap-2.5 sm:grid-cols-[160px_minmax(0,1fr)]">
                        <div className="space-y-1">
                          <Label className="text-xs">Tone</Label>
                          <Select
                            value={block.tone || 'note'}
                            onValueChange={(value) => updateBlock(index, { ...block, tone: value as DocCalloutTone })}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="tip">Tip (green)</SelectItem>
                              <SelectItem value="note">Note (blue)</SelectItem>
                              <SelectItem value="key">Key idea (gold)</SelectItem>
                              <SelectItem value="warning">Watch out (red)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Title (optional)</Label>
                          <Input
                            value={block.title || ''}
                            placeholder="Key takeaway"
                            onChange={(e) => updateBlock(index, { ...block, title: e.target.value || undefined })}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Body (supports Markdown)</Label>
                        <Textarea
                          value={block.body}
                          onChange={(e) => updateBlock(index, { ...block, body: e.target.value })}
                          className="min-h-[84px] text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible raw JSON escape hatch for power users */}
      <Collapsible open={rawOpen} onOpenChange={setRawOpen}>
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="w-full justify-between text-muted-foreground">
            <span className="flex items-center gap-2 text-xs">
              <FileJson className="h-3.5 w-3.5" /> Raw Step Content JSON
            </span>
            <ChevronDown className={`h-4 w-4 transition-transform ${rawOpen ? 'rotate-180' : ''}`} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-2">
          <Textarea
            value={contentJson}
            onChange={(e) => onChange(e.target.value)}
            className="min-h-[180px] font-mono text-xs"
          />
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
