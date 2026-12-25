import { isValidElement, memo, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  Info,
  Lightbulb,
  Play,
  RotateCcw,
  Terminal,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DocBlock } from '@/data/chapters';
import 'highlight.js/styles/github.css';

export type DocHeading = {
  id: string;
  text: string;
  level: 2 | 3;
};

export function slugifyHeading(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 64);
}

/** Extracts real ## and ### headings outside fenced code blocks for the TOC. */
export function extractDocHeadings(markdown: string, used = new Map<string, number>()): DocHeading[] {
  const headings: DocHeading[] = [];
  let inFence = false;
  for (const line of (markdown || '').split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = trimmed.match(/^(#{2,3})\s+(.+?)\s*#*$/);
    if (!match) continue;
    const level = match[1].length as 2 | 3;
    const text = match[2].replace(/[`*_~]/g, '').trim();
    if (!text) continue;
    const base = slugifyHeading(text) || `section-${headings.length + 1}`;
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count}`;
    headings.push({ id, text, level });
  }
  return headings;
}

/** Extracts headings across both legacy doc_md and admin-defined doc_blocks. */
export function extractAllDocHeadings(markdown: string, blocks?: DocBlock[]): DocHeading[] {
  const used = new Map<string, number>();
  const out: DocHeading[] = [];
  if (markdown?.trim()) {
    out.push(...extractDocHeadings(markdown, used));
  }
  if (Array.isArray(blocks)) {
    for (const block of blocks) {
      if (block.type === 'markdown' && block.content?.trim()) {
        out.push(...extractDocHeadings(block.content, used));
      } else if (block.type === 'code_runner' && block.title?.trim()) {
        const base = slugifyHeading(block.title) || `example-${out.length + 1}`;
        const count = used.get(base) ?? 0;
        used.set(base, count + 1);
        out.push({ id: count === 0 ? base : `${base}-${count}`, text: block.title.trim(), level: 3 });
      }
    }
  }
  return out;
}

/** Pulls up to 10 distinct short inline code tokens for quick syntax revision. */
export function extractKeyTerms(markdown: string): string[] {
  const stripped = (markdown || '').replace(/```[\s\S]*?```/g, '');
  const matches = stripped.match(/`([^`\n]{1,28})`/g) || [];
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const m of matches) {
    const t = m.slice(1, -1).trim();
    if (!t || t.length < 2) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(t);
    if (terms.length >= 10) break;
  }
  return terms;
}

function flattenText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(flattenText).join('');
  if (isValidElement(node)) return flattenText((node.props as { children?: ReactNode }).children);
  return '';
}

const RUNNABLE_WEB_LANGS = new Set(['html', 'htm', 'svg']);
const RUNNABLE_JS_LANGS = new Set(['js', 'javascript', 'mjs']);
const RUNNABLE_CSS_LANGS = new Set(['css']);

export function isLanguageRunnable(lang: string): boolean {
  const lower = (lang || '').toLowerCase();
  return RUNNABLE_WEB_LANGS.has(lower) || RUNNABLE_JS_LANGS.has(lower) || RUNNABLE_CSS_LANGS.has(lower);
}

function buildSandboxSrcDoc(code: string, lang: string, expectedOutput?: string): string {
  const lower = lang.toLowerCase();
  if (RUNNABLE_WEB_LANGS.has(lower)) {
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:12px;margin:0;color:#171A35;background:#fff;}</style></head><body>${code}</body></html>`;
  }
  if (RUNNABLE_CSS_LANGS.has(lower)) {
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:12px;margin:0;color:#171A35;background:#fff;}${code}</style></head><body><div class="box card demo"><h2>Preview Heading</h2><p>Sample paragraph styled by your CSS above.</p><button>Sample button</button></div></body></html>`;
  }
  const safeCode = code.replace(/<\/script>/gi, '<\\/script>');
  const safeExpected = JSON.stringify((expectedOutput || '').trim());
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;padding:12px;margin:0;background:#0B0D10;color:#EEF1F5;white-space:pre-wrap;line-height:1.55;}.err{color:#FF8E85;}.muted{color:#A8B2C1;}.ok{margin-top:8px;padding:6px 10px;border-radius:8px;background:rgba(86,211,154,0.16);color:#56D39A;font-family:system-ui,sans-serif;font-size:12px;font-weight:600;}.miss{margin-top:8px;padding:6px 10px;border-radius:8px;background:rgba(242,193,78,0.16);color:#F2C14E;font-family:system-ui,sans-serif;font-size:12px;font-weight:600;}</style></head><body><div id="out"><span class="muted">Output appears here…</span></div><script>
const out = document.getElementById('out');
const expected = ${safeExpected};
const lines = [];
const fmt = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v, null, 2); } catch { return String(v); } };
const esc = (s) => s.replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]));
const render = () => {
  let html = lines.length
    ? lines.map(l => '<div class="' + l.cls + '">' + esc(l.text) + '</div>').join('')
    : '<span class="muted">(No console output)</span>';
  if (expected) {
    const combined = lines.map(l => l.text).join('\\n').trim();
    html += combined.includes(expected)
      ? '<div class="ok">Matches expected output</div>'
      : '<div class="miss">Expected output to include: ' + esc(expected) + '</div>';
  }
  out.innerHTML = html;
};
console.log = (...a) => { lines.push({ cls: '', text: a.map(fmt).join(' ') }); render(); };
console.warn = (...a) => { lines.push({ cls: '', text: 'warn: ' + a.map(fmt).join(' ') }); render(); };
console.error = (...a) => { lines.push({ cls: 'err', text: 'error: ' + a.map(fmt).join(' ') }); render(); };
try {
  ${safeCode}
  render();
} catch (e) {
  lines.push({ cls: 'err', text: String(e) });
  render();
}
</script></body></html>`;
}

export function DocsCodeCard({
  id,
  title,
  code,
  lang,
  expectedOutput,
  hint,
  runnable,
  defaultOpen = false,
  children,
}: {
  id?: string;
  title?: string;
  code: string;
  lang: string;
  expectedOutput?: string;
  hint?: string;
  runnable?: boolean;
  defaultOpen?: boolean;
  children?: ReactNode;
}) {
  const lower = (lang || '').toLowerCase();
  const canRun = (runnable ?? true) && isLanguageRunnable(lower);
  const [copied, setCopied] = useState(false);
  const [tryOpen, setTryOpen] = useState(Boolean(defaultOpen && canRun));
  const [hintOpen, setHintOpen] = useState(false);
  const [draft, setDraft] = useState(code);
  const [runKey, setRunKey] = useState(0);
  const [hasRun, setHasRun] = useState(Boolean(defaultOpen && canRun));

  const displayLang = lang ? lang.toUpperCase() : 'CODE';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore clipboard refusal */
    }
  };

  const handleToggleTry = () => {
    if (!tryOpen) {
      setDraft(code);
      setHasRun(true);
      setRunKey((k) => k + 1);
    }
    setTryOpen((o) => !o);
  };

  return (
    <div id={id} className="not-prose my-4 overflow-hidden rounded-xl border border-border bg-card scroll-mt-48">
      <div
        data-doc-chrome="true"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-secondary/55 px-3.5 py-2 select-none"
      >
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground min-w-0">
          <Terminal className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span className="truncate">{title || 'Example'}</span>
          <span className="rounded bg-background px-1.5 py-0.5 font-mono text-[13px] font-semibold text-muted-foreground border border-border/70 shrink-0">
            {displayLang}
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {hint && (
            <button
              type="button"
              onClick={() => setHintOpen((o) => !o)}
              aria-expanded={hintOpen}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" /> Hint
            </button>
          )}
          {canRun && (
            <button
              type="button"
              onClick={handleToggleTry}
              aria-expanded={tryOpen}
              className="forge-press inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 py-1 text-[13px] font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
            >
              {tryOpen ? (
                <>
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Close
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" /> Try it yourself
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label={copied ? 'Copied code' : 'Copy code'}
            className="forge-press inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[13px] font-semibold text-foreground hover:bg-secondary transition-colors"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> Copy
              </>
            )}
          </button>
        </div>
      </div>

      {hint && hintOpen && (
        <div className="border-b border-border/70 bg-learn/15 px-3.5 py-2.5 text-[13px] text-foreground flex items-start gap-2">
          <Lightbulb className="h-4 w-4 text-reward-text shrink-0 mt-0.5" aria-hidden="true" />
          <span>{hint}</span>
        </div>
      )}

      {!tryOpen && (
        <pre className="m-0 overflow-x-auto bg-[#F7F9FC] dark:bg-[#0B0D10] p-4 text-[13.5px] leading-6 font-mono text-foreground">
          {children ?? <code>{code}</code>}
        </pre>
      )}

      {expectedOutput && !tryOpen && (
        <div className="border-t border-border/70 bg-background/70 px-3.5 py-2 text-[13px] text-muted-foreground flex items-center gap-2">
          <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" aria-hidden="true" />
          <span>Expected output: <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-foreground">{expectedOutput}</code></span>
        </div>
      )}

      {canRun && tryOpen && (
        <div className="bg-background p-3 space-y-2.5">
          <div data-doc-chrome="true" className="flex flex-wrap items-center justify-between gap-2 select-none">
            <p className="text-[13px] font-semibold text-foreground">
              Interactive sandbox — edit and run locally
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDraft(code);
                  setRunKey((k) => k + 1);
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  setHasRun(true);
                  setRunKey((k) => k + 1);
                }}
                className="forge-press inline-flex min-h-9 items-center gap-1.5 rounded-lg gradient-golden px-3.5 text-[13px] font-bold text-reward-foreground"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" /> Run
              </button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              aria-label="Editable example code"
              className="min-h-[168px] w-full rounded-lg border border-input bg-[#F7F9FC] dark:bg-[#0B0D10] p-3 font-mono text-[13px] leading-5 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            {hasRun && (
              <iframe
                key={runKey}
                title="Interactive code preview"
                sandbox="allow-scripts"
                srcDoc={buildSandboxSrcDoc(draft, lower, expectedOutput)}
                className="min-h-[168px] w-full rounded-lg border border-border bg-white dark:bg-[#0B0D10]"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function DocsImage({
  url,
  alt,
  caption,
  width = 'wide',
}: {
  url: string;
  alt: string;
  caption?: string;
  width?: 'full' | 'wide' | 'center';
}) {
  const [failed, setFailed] = useState(false);
  if (!url) return null;
  const maxClass =
    width === 'center' ? 'max-w-md mx-auto' : width === 'wide' ? 'max-w-2xl' : 'w-full';

  return (
    <figure className={cn('not-prose my-5 space-y-2', maxClass)}>
      {failed ? (
        <div className="rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-6 text-center text-sm text-muted-foreground">
          Image could not be loaded: {alt}
        </div>
      ) : (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full rounded-xl border border-border bg-card object-contain"
        />
      )}
      {caption && (
        <figcaption className="text-center text-[13px] text-muted-foreground leading-5">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

const CALLOUT_TONES = {
  tip: { cls: 'border-success/35 bg-success/10 text-foreground [&_svg]:text-success-text', label: 'Tip', Icon: Lightbulb },
  warning: { cls: 'border-error/35 bg-error/10 text-foreground [&_svg]:text-error', label: 'Watch out', Icon: AlertTriangle },
  key: { cls: 'border-learn/50 bg-learn/15 text-foreground [&_svg]:text-reward-text', label: 'Key idea', Icon: BookmarkCheck },
  note: { cls: 'border-primary/30 bg-primary/10 text-foreground [&_svg]:text-primary', label: 'Note', Icon: Info },
} as const;

export function DocsCallout({
  tone,
  title,
  children,
}: {
  tone: 'tip' | 'note' | 'warning' | 'key';
  title?: string;
  children: ReactNode;
}) {
  const cfg = CALLOUT_TONES[tone] || CALLOUT_TONES.note;
  const Icon = cfg.Icon;
  return (
    <div className={cn('not-prose my-4 flex items-start gap-3 rounded-xl border p-4 text-[15px] leading-6', cfg.cls)}>
      <Icon className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 flex-1 [&_p]:m-0 [&_p+p]:mt-2">
        {title && <p className="font-semibold text-foreground mb-0.5">{title}</p>}
        {children}
      </div>
    </div>
  );
}

const CALLOUT_MATCHERS: Array<{ re: RegExp; tone: 'tip' | 'note' | 'warning' | 'key' }> = [
  { re: /^(tip|pro tip|best practice)\s*:/i, tone: 'tip' },
  { re: /^(warning|caution|common mistake|pitfall|watch out)\s*:/i, tone: 'warning' },
  { re: /^(key idea|key takeaway|important|summary|rule of thumb)\s*:/i, tone: 'key' },
  { re: /^(note|remember|example)\s*:/i, tone: 'note' },
];

function parseFenceRunnable(meta: string, defaultRunnable: boolean): boolean {
  const m = (meta || '').toLowerCase();
  if (/\b(no-run|norun|static|readonly)\b|runnable\s*=\s*false/.test(m)) return false;
  if (/\b(run|runnable)\b|runnable\s*=\s*true/.test(m)) return true;
  return defaultRunnable;
}

// Tiny remark plugin (zero extra deps) to forward code-fence meta (`no-run`, `static`, `run`) to hast properties
// so rehype-highlight and react-markdown v10 never drop it before DocsCodeCard reads it.
type MdNode = { type?: string; meta?: string | null; data?: { hProperties?: Record<string, unknown>; meta?: string }; children?: MdNode[] };
function remarkForwardCodeMeta() {
  const walk = (node: MdNode) => {
    if (node.type === 'code' && node.meta) {
      node.data = node.data || {};
      node.data.hProperties = { ...(node.data.hProperties || {}), 'data-meta': String(node.meta) };
    }
    if (Array.isArray(node.children)) node.children.forEach(walk);
  };
  return (tree: MdNode) => walk(tree);
}

function makePreRenderer(defaultRunnable: boolean): Components['pre'] {
  return ({ children }) => {
    const child = Array.isArray(children) ? children[0] : children;
    if (isValidElement(child)) {
      const childProps = child.props as {
        className?: string;
        children?: ReactNode;
        'data-meta'?: string;
        node?: { data?: { meta?: string }; properties?: { metastring?: string; dataMeta?: string } };
      };
      const cls = String(childProps.className || '');
      const langMatch = cls.match(/language-([\w-]+)/);
      const lang = langMatch?.[1] || '';
      const meta = String(
        childProps['data-meta'] ||
        childProps.node?.properties?.dataMeta ||
        childProps.node?.data?.meta ||
        childProps.node?.properties?.metastring ||
        ''
      );
      const rawCode = flattenText(childProps.children).replace(/\n$/, '');
      return (
        <DocsCodeCard code={rawCode} lang={lang} runnable={parseFenceRunnable(meta, defaultRunnable)}>
          {children}
        </DocsCodeCard>
      );
    }
    return <pre>{children}</pre>;
  };
}

// Module-level stable renderers so React never unmounts/remounts headings, code blocks, or tables
// on parent re-renders (which would collapse live selections and CSS Custom Highlight ranges).
const STATIC_MD_COMPONENTS: Partial<Components> = {
  img: ({ src, alt, title }) => (
    <DocsImage url={src || ''} alt={alt || ''} caption={title || undefined} width="wide" />
  ),
  blockquote: ({ children }) => {
    const plain = flattenText(children).trim();
    const matched = CALLOUT_MATCHERS.find((m) => m.re.test(plain));
    if (matched) {
      return <DocsCallout tone={matched.tone}>{children}</DocsCallout>;
    }
    return (
      <blockquote className="my-4 rounded-r-xl border-l-4 border-primary bg-primary/5 py-2.5 pl-4 pr-3 text-foreground not-italic">
        {children}
      </blockquote>
    );
  },
  table: ({ children }) => (
    <div className="not-prose my-4 overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-secondary/70 text-foreground">{children}</thead>,
  th: ({ children }) => (
    <th className="border-b border-border px-4 py-2.5 font-semibold whitespace-nowrap">{children}</th>
  ),
  td: ({ children }) => (
    <td className="border-b border-border/70 px-4 py-2.5 text-foreground/95 align-top">{children}</td>
  ),
  tr: ({ children }) => <tr className="last:[&>td]:border-b-0 even:bg-secondary/20">{children}</tr>,
};

type DocsMarkdownProps = {
  content: string;
  fontScale?: 'sm' | 'md' | 'lg';
  headingIds?: string[];
  allowTryIt?: boolean;
  className?: string;
};

export const DocsMarkdown = memo(function DocsMarkdown({
  content,
  fontScale = 'md',
  headingIds,
  allowTryIt = true,
  className,
}: DocsMarkdownProps) {
  const fallbackIds = useMemo(() => extractDocHeadings(content).map((h) => h.id), [content]);
  const ids = headingIds ?? fallbackIds;
  const idsKey = ids.join('|');

  // Keep h2/h3 component function identities stable across re-renders so DOM nodes & heading highlights never unmount.
  const components = useMemo<Components>(() => {
    const idList = idsKey ? idsKey.split('|') : [];
    const pickId = (children: ReactNode, occMap: Map<string, number>) => {
      const slug = slugifyHeading(flattenText(children));
      const matched = idList.filter((id) => id === slug || (slug && id.startsWith(`${slug}-`)));
      const seen = occMap.get(slug) ?? 0;
      occMap.set(slug, seen + 1);
      return matched[seen] || idList[seen] || slug;
    };
    const h2Map = new Map<string, number>();
    const h3Map = new Map<string, number>();
    return {
      ...STATIC_MD_COMPONENTS,
      pre: makePreRenderer(allowTryIt),
      h2: ({ children, ...props }) => {
        const id = pickId(children, h2Map);
        return (
          <h2 id={id} {...props}>
            {children}
          </h2>
        );
      },
      h3: ({ children, ...props }) => {
        const id = pickId(children, h3Map);
        return (
          <h3 id={id} {...props}>
            {children}
          </h3>
        );
      },
    };
  }, [idsKey, allowTryIt]);

  const markdownTree = useMemo(() => (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkForwardCodeMeta]}
      rehypePlugins={[rehypeHighlight]}
      components={components}
    >
      {content}
    </ReactMarkdown>
  ), [content, components]);

  if (!content) return null;

  const scaleClass =
    fontScale === 'sm'
      ? 'text-[14.5px] leading-[1.65]'
      : fontScale === 'lg'
        ? 'text-[17.5px] leading-[1.78]'
        : 'text-[16px] leading-[1.72]';

  return (
    <div
      className={cn(
        'forge-docs prose max-w-none dark:prose-invert',
        scaleClass,
        'prose-headings:font-display prose-headings:tracking-[-0.015em] prose-headings:text-foreground prose-headings:scroll-mt-48',
        'prose-h2:mt-8 prose-h2:mb-3 prose-h2:pb-2 prose-h2:border-b prose-h2:border-border/80 prose-h2:text-[22px] prose-h2:leading-[28px] prose-h2:font-semibold',
        'prose-h3:mt-6 prose-h3:mb-2 prose-h3:text-[18px] prose-h3:leading-[25px] prose-h3:font-semibold',
        'prose-p:my-3 prose-p:max-w-[72ch] prose-p:text-foreground/95',
        'prose-li:my-1 prose-li:max-w-[70ch] prose-li:text-foreground/95',
        'prose-strong:text-foreground prose-strong:font-semibold',
        'prose-a:text-primary prose-a:font-semibold prose-a:no-underline hover:prose-a:underline',
        'prose-code:before:content-none prose-code:after:content-none',
        'prose-code:rounded-md prose-code:bg-secondary/90 prose-code:px-1.5 prose-code:py-0.5 prose-code:font-mono prose-code:text-[0.9em] prose-code:font-semibold prose-code:text-foreground',
        'prose-pre:p-0 prose-pre:m-0 prose-pre:bg-transparent prose-pre:border-0',
        className
      )}
    >
      {markdownTree}
    </div>
  );
});
