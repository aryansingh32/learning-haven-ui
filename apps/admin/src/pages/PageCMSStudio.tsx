import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Code,
  Eye,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import api from '../services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useConfirm } from '@/components/ConfirmDialog';
import { toast } from 'sonner';

interface AdminCmsPage {
  page_key: string;
  route_path: string;
  title: string;
  category: string;
  description: string | null;
  is_enabled: boolean;
  has_default?: boolean;
  content_json: Record<string, any>;
  updated_at?: string;
}

type EditorMode = 'visual' | 'json';

function humanizeKey(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function isPlainObject(v: unknown): v is Record<string, any> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function RecursiveContentEditor({
  value,
  onChange,
  pathPrefix = '',
}: {
  value: Record<string, any>;
  onChange: (next: Record<string, any>) => void;
  pathPrefix?: string;
}) {
  const entries = Object.entries(value || {});

  const updateKey = (k: string, nextVal: any) => {
    onChange({ ...value, [k]: nextVal });
  };

  return (
    <div className="space-y-4">
      {entries.map(([key, val]) => {
        const label = humanizeKey(key);
        const fieldId = `${pathPrefix}-${key}`;

        if (typeof val === 'boolean') {
          return (
            <div key={fieldId} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/20 px-3.5 py-2.5">
              <Label htmlFor={fieldId} className="text-xs font-semibold cursor-pointer">{label}</Label>
              <Switch id={fieldId} checked={val} onCheckedChange={(c) => updateKey(key, c)} />
            </div>
          );
        }

        if (typeof val === 'number') {
          return (
            <div key={fieldId} className="space-y-1.5">
              <Label htmlFor={fieldId} className="text-xs font-semibold">{label}</Label>
              <Input
                id={fieldId}
                type="number"
                value={Number.isFinite(val) ? val : 0}
                onChange={(e) => updateKey(key, Number(e.target.value) || 0)}
              />
            </div>
          );
        }

        if (typeof val === 'string') {
          const isLong = val.length > 85 || val.includes('\n');
          return (
            <div key={fieldId} className="space-y-1.5">
              <Label htmlFor={fieldId} className="text-xs font-semibold">{label}</Label>
              {isLong ? (
                <Textarea
                  id={fieldId}
                  rows={3}
                  value={val}
                  onChange={(e) => updateKey(key, e.target.value)}
                />
              ) : (
                <Input
                  id={fieldId}
                  value={val}
                  onChange={(e) => updateKey(key, e.target.value)}
                />
              )}
            </div>
          );
        }

        if (Array.isArray(val)) {
          const isObjectArray = val.some((item) => isPlainObject(item));
          return (
            <div key={fieldId} className="space-y-2.5 rounded-xl border border-border bg-secondary/15 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold">{label} ({val.length})</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const template = val[0];
                    if (isPlainObject(template)) {
                      const blank: Record<string, any> = {};
                      for (const [tk, tv] of Object.entries(template)) {
                        blank[tk] = typeof tv === 'number' ? 0 : typeof tv === 'boolean' ? true : '';
                      }
                      updateKey(key, [...val, blank]);
                    } else {
                      updateKey(key, [...val, '']);
                    }
                  }}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Item
                </Button>
              </div>

              {val.length === 0 ? (
                <p className="text-xs text-muted-foreground">No items configured. Click Add Item to create one.</p>
              ) : (
                <div className="space-y-2.5">
                  {val.map((item, idx) => (
                    <div key={`${fieldId}-${idx}`} className="rounded-lg border border-border bg-card p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-muted-foreground">#{idx + 1}</span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={idx === 0}
                            onClick={() => {
                              const next = [...val];
                              [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                              updateKey(key, next);
                            }}
                            title="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={idx === val.length - 1}
                            onClick={() => {
                              const next = [...val];
                              [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                              updateKey(key, next);
                            }}
                            title="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => {
                              const next = [...val];
                              next.splice(idx, 1);
                              updateKey(key, next);
                            }}
                            title="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      {isObjectArray && isPlainObject(item) ? (
                        <RecursiveContentEditor
                          value={item}
                          pathPrefix={`${fieldId}-${idx}`}
                          onChange={(updatedObj) => {
                            const next = [...val];
                            next[idx] = updatedObj;
                            updateKey(key, next);
                          }}
                        />
                      ) : (
                        <Input
                          value={String(item ?? '')}
                          onChange={(e) => {
                            const next = [...val];
                            next[idx] = e.target.value;
                            updateKey(key, next);
                          }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        }

        if (isPlainObject(val)) {
          return (
            <div key={fieldId} className="space-y-3 rounded-xl border border-border bg-secondary/15 p-3.5">
              <p className="text-xs font-semibold text-primary">{label}</p>
              <RecursiveContentEditor
                value={val}
                pathPrefix={fieldId}
                onChange={(updatedNested) => updateKey(key, updatedNested)}
              />
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}

export default function PageCMSStudio() {
  const queryClient = useQueryClient();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedKey = searchParams.get('key');

  const [selectedKey, setSelectedKey] = useState<string>(requestedKey || 'site_shell');
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<EditorMode>('visual');
  const [draft, setDraft] = useState<AdminCmsPage | null>(null);
  const [jsonRaw, setJsonRaw] = useState('{}');
  const [jsonError, setJsonError] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [newPage, setNewPage] = useState({
    page_key: '',
    title: '',
    route_path: '/',
    category: 'Custom',
    description: '',
  });

  const { data: pagesList, isLoading, isError, refetch, isFetching } = useQuery<AdminCmsPage[]>({
    queryKey: ['admin-cms-pages'],
    queryFn: async () => {
      const res = await api.get('/admin/cms/pages');
      return Array.isArray(res.data?.pages) ? res.data.pages : [];
    },
  });

  const pages = pagesList || [];

  useEffect(() => {
    if (requestedKey && pages.some((p) => p.page_key === requestedKey)) {
      setSelectedKey(requestedKey);
    } else if (pages.length > 0 && !pages.some((p) => p.page_key === selectedKey)) {
      setSelectedKey(pages[0].page_key);
    }
  }, [requestedKey, pages, selectedKey]);

  const activeServerPage = useMemo(
    () => pages.find((p) => p.page_key === selectedKey) || pages[0] || null,
    [pages, selectedKey]
  );

  useEffect(() => {
    if (!activeServerPage) return;
    setDraft(structuredClone(activeServerPage));
    setJsonRaw(JSON.stringify(activeServerPage.content_json || {}, null, 2));
    setJsonError('');
  }, [activeServerPage]);

  const groupedPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? pages.filter(
          (p) =>
            p.page_key.toLowerCase().includes(q) ||
            p.title.toLowerCase().includes(q) ||
            p.route_path.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
        )
      : pages;

    const groups = new Map<string, AdminCmsPage[]>();
    for (const p of filtered) {
      const cat = p.category || 'General';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat)!.push(p);
    }
    return Array.from(groups.entries());
  }, [pages, search]);

  const saveMut = useMutation({
    mutationFn: async (payload: {
      pageKey: string;
      body: {
        title: string;
        route_path: string;
        category: string;
        description: string | null;
        is_enabled: boolean;
        content_json: Record<string, any>;
      };
    }) => {
      const res = await api.put(`/admin/cms/pages/${encodeURIComponent(payload.pageKey)}`, payload.body);
      return res.data?.page as AdminCmsPage;
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['admin-cms-pages'] });
      toast.success(`Saved "${saved?.title || selectedKey}"`);
    },
    onError: (e: any) => toast.error(e.response?.data?.error || e.message),
  });

  const resetMut = useMutation({
    mutationFn: async (pageKey: string) => {
      const res = await api.post(`/admin/cms/pages/${encodeURIComponent(pageKey)}/reset`);
      return res.data?.page as AdminCmsPage;
    },
    onSuccess: (resetPage) => {
      queryClient.invalidateQueries({ queryKey: ['admin-cms-pages'] });
      if (resetPage) {
        setDraft(structuredClone(resetPage));
        setJsonRaw(JSON.stringify(resetPage.content_json || {}, null, 2));
      }
      toast.success('Reset to built-in defaults');
    },
    onError: (e: any) => toast.error(e.response?.data?.error || e.message),
  });

  const createCustomMut = useMutation({
    mutationFn: async () => {
      const cleanKey = newPage.page_key.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      if (!cleanKey) throw new Error('Enter a valid page_key');
      const res = await api.put(`/admin/cms/pages/${encodeURIComponent(cleanKey)}`, {
        title: newPage.title.trim() || cleanKey,
        route_path: newPage.route_path.trim() || '/',
        category: newPage.category.trim() || 'Custom',
        description: newPage.description.trim() || null,
        is_enabled: true,
        content_json: { pageTitle: newPage.title.trim() || cleanKey, subtitle: '' },
      });
      return res.data?.page as AdminCmsPage;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['admin-cms-pages'] });
      setShowNewForm(false);
      setNewPage({ page_key: '', title: '', route_path: '/', category: 'Custom', description: '' });
      if (created?.page_key) {
        setSelectedKey(created.page_key);
        setSearchParams({ key: created.page_key }, { replace: true });
      }
      toast.success('Custom CMS page created');
    },
    onError: (e: any) => toast.error(e.response?.data?.error || e.message),
  });

  const handleSave = () => {
    if (!draft) return;
    let contentPayload = draft.content_json;
    if (mode === 'json') {
      try {
        contentPayload = JSON.parse(jsonRaw);
        setJsonError('');
      } catch {
        setJsonError('Invalid JSON syntax. Fix before saving.');
        return;
      }
    }

    saveMut.mutate({
      pageKey: draft.page_key,
      body: {
        title: draft.title,
        route_path: draft.route_path,
        category: draft.category,
        description: draft.description,
        is_enabled: draft.is_enabled,
        content_json: contentPayload,
      },
    });
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-center space-y-3 max-w-xl">
        <AlertCircle className="h-7 w-7 text-red-300 mx-auto" />
        <p className="text-sm text-red-200">Could not load per-page CMS records.</p>
        <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
          {isFetching ? 'Retrying…' : 'Retry'}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl">
      {confirmDialog}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Per-Page CMS Studio</h2>
          <p className="text-muted-foreground mt-1">
            Control headlines, labels, buttons, navigation, FAQs, and toggles across every learner page without redeploying.
          </p>
        </div>
        <Button variant="outline" onClick={() => setShowNewForm((v) => !v)}>
          <Plus className="h-4 w-4 mr-1.5" /> New Custom Page Key
        </Button>
      </div>

      {showNewForm && (
        <Card className="border-primary/40">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Add Custom Page Key</CardTitle>
            <CardDescription>Register a new CMS content slot in PostgreSQL for custom pages or widgets.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Page Key</Label>
                <Input
                  placeholder="e.g. hackathon_banner"
                  value={newPage.page_key}
                  onChange={(e) => setNewPage((p) => ({ ...p, page_key: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Title</Label>
                <Input
                  placeholder="Hackathon Promo"
                  value={newPage.title}
                  onChange={(e) => setNewPage((p) => ({ ...p, title: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Route Path</Label>
                <Input
                  placeholder="/events"
                  value={newPage.route_path}
                  onChange={(e) => setNewPage((p) => ({ ...p, route_path: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Category</Label>
                <Input
                  placeholder="Custom"
                  value={newPage.category}
                  onChange={(e) => setNewPage((p) => ({ ...p, category: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowNewForm(false)}>Cancel</Button>
              <Button onClick={() => createCustomMut.mutate()} disabled={createCustomMut.isPending || !newPage.page_key.trim()}>
                {createCustomMut.isPending ? 'Creating…' : 'Create Page Entry'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[310px_minmax(0,1fr)] items-start">
        {/* Left Navigation Panel */}
        <Card className="border border-border">
          <CardHeader className="pb-3 space-y-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              Pages ({pages.length})
            </CardTitle>
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter pages or routes..."
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-5 max-h-[65vh] overflow-y-auto">
            {groupedPages.map(([category, items]) => (
              <div key={category} className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground px-2">{category}</p>
                <div className="space-y-1">
                  {items.map((p) => {
                    const active = draft?.page_key === p.page_key;
                    return (
                      <button
                        key={p.page_key}
                        type="button"
                        onClick={() => {
                          setSelectedKey(p.page_key);
                          setSearchParams({ key: p.page_key }, { replace: true });
                        }}
                        className={`w-full text-left rounded-lg px-3 py-2.5 transition-colors border ${
                          active
                            ? 'border-primary/50 bg-primary/15 text-foreground'
                            : 'border-transparent hover:bg-secondary/40 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold truncate">{p.title}</span>
                          {!p.is_enabled && (
                            <span className="shrink-0 rounded-md bg-destructive/15 px-1.5 py-0.5 text-[11px] font-medium text-red-300 border border-destructive/30">
                              Off
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-muted-foreground truncate mt-0.5">{p.route_path}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Right Editor Pane */}
        {draft ? (
          <Card className="border border-border">
            <CardHeader className="border-b border-border space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-secondary text-foreground">
                      {draft.page_key}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{draft.route_path}</span>
                  </div>
                  <CardTitle className="text-xl">{draft.title}</CardTitle>
                  {draft.description && <CardDescription>{draft.description}</CardDescription>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 rounded-lg bg-accent p-0.5">
                    <button
                      type="button"
                      onClick={() => setMode('visual')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        mode === 'visual' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" /> Visual Fields
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('json');
                        setJsonRaw(JSON.stringify(draft.content_json || {}, null, 2));
                      }}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        mode === 'json' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                      }`}
                    >
                      <Code className="w-3.5 h-3.5" /> Raw JSON
                    </button>
                  </div>

                  {draft.has_default !== false && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={resetMut.isPending}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: `Reset "${draft.title}"?`,
                            description: 'This restores the built-in default content for this page key.',
                            confirmLabel: 'Reset',
                            variant: 'destructive',
                          })
                        ) {
                          resetMut.mutate(draft.page_key);
                        }
                      }}
                    >
                      <RotateCcw className="w-4 h-4 mr-1.5" />
                      Reset
                    </Button>
                  )}

                  <Button type="button" onClick={handleSave} disabled={saveMut.isPending}>
                    {saveMut.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Save className="w-4 h-4 mr-1.5" />}
                    Save Changes
                  </Button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-1">
                <div className="space-y-1">
                  <Label className="text-xs">Title</Label>
                  <Input
                    value={draft.title}
                    onChange={(e) => setDraft((prev) => prev ? { ...prev, title: e.target.value } : prev)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Route Path</Label>
                  <Input
                    value={draft.route_path}
                    onChange={(e) => setDraft((prev) => prev ? { ...prev, route_path: e.target.value } : prev)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Category</Label>
                  <Input
                    value={draft.category}
                    onChange={(e) => setDraft((prev) => prev ? { ...prev, category: e.target.value } : prev)}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/25 px-3 py-2 sm:mt-4">
                  <Label htmlFor="page-enabled-switch" className="text-xs font-semibold cursor-pointer">
                    Page Enabled
                  </Label>
                  <Switch
                    id="page-enabled-switch"
                    checked={draft.is_enabled}
                    onCheckedChange={(checked) => setDraft((prev) => prev ? { ...prev, is_enabled: checked } : prev)}
                  />
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-6">
              {mode === 'visual' ? (
                <RecursiveContentEditor
                  value={draft.content_json || {}}
                  pathPrefix={draft.page_key}
                  onChange={(nextContent) =>
                    setDraft((prev) => (prev ? { ...prev, content_json: nextContent } : prev))
                  }
                />
              ) : (
                <div className="space-y-2">
                  <Textarea
                    rows={22}
                    value={jsonRaw}
                    onChange={(e) => {
                      setJsonRaw(e.target.value);
                      setJsonError('');
                    }}
                    className="font-mono text-xs bg-accent/20"
                    spellCheck={false}
                  />
                  {jsonError && (
                    <p className="text-xs text-destructive flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {jsonError}
                    </p>
                  )}
                </div>
              )}

              {draft.updated_at && (
                <p className="mt-6 border-t border-border pt-3 text-xs text-muted-foreground tabular-nums">
                  Last updated: {new Date(draft.updated_at).toLocaleString()}
                </p>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-16 text-center text-sm text-muted-foreground">
              Select a page on the left to edit its content.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
