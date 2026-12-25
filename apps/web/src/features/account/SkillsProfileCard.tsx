import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Award, Code2, Hammer, Loader2, Plus, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { LEVELS, accountApi, type Skill, type SkillCategory, type SkillLevel } from './account.service';

const CATEGORIES: Array<{ value: SkillCategory | ''; label: string }> = [
  { value: '', label: 'No category' },
  { value: 'language', label: 'Language' },
  { value: 'framework', label: 'Framework' },
  { value: 'tool', label: 'Tool' },
  { value: 'concept', label: 'Concept' },
  { value: 'soft', label: 'Soft skill' },
];
const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const same = (a: Skill[], b: Skill[]) => JSON.stringify(a) === JSON.stringify(b);

/** Skills profile on the Profile page (slice W2-A1): what you say you know, and what your work on Forge shows. */
export function SkillsProfileCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['skills-profile'], queryFn: accountApi.skills, retry: false });
  const [draft, setDraft] = useState<Skill[]>([]);
  const [name, setName] = useState('');
  const [level, setLevel] = useState<SkillLevel>('intermediate');
  const [category, setCategory] = useState<SkillCategory | ''>('');
  const [showAddForm, setShowAddForm] = useState(false);
  const savedSkills = useMemo(
    () =>
      Array.isArray(q.data?.skills)
        ? q.data.skills.filter((s): s is Skill => Boolean(s && typeof s.name === 'string' && s.name.trim()))
        : [],
    [q.data?.skills],
  );
  const suggestions = useMemo(
    () =>
      Array.isArray(q.data?.suggestions)
        ? q.data.suggestions.filter((s) => Boolean(s && typeof s.name === 'string' && s.name.trim()))
        : [],
    [q.data?.suggestions],
  );
  useEffect(() => { if (q.data) setDraft(savedSkills); }, [q.data, savedSkills]);
  const save = useMutation({
    mutationFn: accountApi.saveSkills,
    onSuccess: (data) => { qc.setQueryData(['skills-profile'], data); toast.success('Skills saved'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const dirty = q.data ? !same(draft, savedSkills) : false;
  const names = useMemo(() => new Set(draft.map((s) => (s.name || '').toLowerCase())), [draft]);
  const trimmed = name.replace(/\s+/g, ' ').trim();
  const nameProblem = !trimmed ? null : trimmed.length > 40 ? 'Up to 40 characters.' : /[<>{}]/.test(trimmed) ? 'No < > { } characters.' : names.has(trimmed.toLowerCase()) ? 'Already on your list.' : null;
  const full = draft.length >= 30;

  const add = (skill: Skill) => setDraft((d) => (d.some((s) => (s.name || '').toLowerCase() === skill.name.toLowerCase()) || d.length >= 30 ? d : [...d, skill]));
  const evidence = Array.isArray(q.data?.evidence) ? q.data.evidence.filter((e) => Boolean(e && typeof e.skill === 'string')) : [];
  const practice = evidence.filter((e) => e.source === 'practice');
  const certs = evidence.filter((e) => e.source === 'certificate');
  const projects = evidence.filter((e) => e.source === 'project');

  return (
    <section className="space-y-6" aria-labelledby="skills-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <h2 id="skills-h" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
          Skills profile
        </h2>
        {dirty && (
          <span className="inline-flex items-center rounded-full bg-learn/20 px-2.5 py-0.5 text-[13px] font-semibold text-reward-text">
            Unsaved changes
          </span>
        )}
      </div>
      {q.isLoading && (
        <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <span>Loading skills…</span>
        </div>
      )}
      {q.isError && <p className="text-sm text-muted-foreground">Your skills can&apos;t be loaded right now.</p>}
      {q.data && (
        <>
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-2">Your skills</h3>
            {draft.length === 0 ? (
              <p className="text-sm text-muted-foreground">Add the languages, frameworks and tools you know, and how well.</p>
            ) : (
              <ul className="divide-y divide-border" aria-label="Your skills">
                {draft.map((s, i) => (
                  <li key={s.name} className="flex flex-wrap items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1 text-base font-semibold text-foreground">{s.name}</span>
                    <select aria-label={`Level for ${s.name}`} className={cn(selectCls, 'min-h-11')} value={s.level}
                      onChange={(e) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, level: e.target.value as SkillLevel } : x)))}>
                      {LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                    </select>
                    <button type="button" aria-label={`Remove ${s.name}`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-error transition-colors"
                      onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!showAddForm && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="sm:hidden min-h-9"
              onClick={() => setShowAddForm(true)}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add skill
            </Button>
          )}

          <form
            className={cn(
              'gap-2 sm:grid sm:grid-cols-[1fr_auto_auto_auto] sm:items-end',
              showAddForm ? 'grid' : 'hidden'
            )}
            onSubmit={(e) => {
              e.preventDefault();
              if (!trimmed || nameProblem || full) return;
              add({ name: trimmed, level, category: category || null });
              setName('');
            }}
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="skill-name">Add a skill</Label>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="sm:hidden text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Hide
                </button>
              </div>
              <Input id="skill-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Java, React, SQL" maxLength={60}
                aria-invalid={Boolean(nameProblem)} aria-describedby="skill-name-hint" />
            </div>
            <select aria-label="Level" className={selectCls} value={level} onChange={(e) => setLevel(e.target.value as SkillLevel)}>
              {LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
            <select aria-label="Category" className={selectCls} value={category} onChange={(e) => setCategory(e.target.value as SkillCategory | '')}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <Button type="submit" size="sm" variant="outline" className="min-h-9" disabled={!trimmed || Boolean(nameProblem) || full}><Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Add</Button>
            <p id="skill-name-hint" className={nameProblem ? 'text-xs text-destructive sm:col-span-4' : 'text-xs text-muted-foreground sm:col-span-4'}>
              {nameProblem ?? (full ? 'You have the maximum of 30 skills.' : `${draft.length} of 30. Remember to save.`)}
            </p>
          </form>

          {suggestions.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-2">From your resume</h3>
              <div className="flex flex-wrap gap-2">
                {suggestions.filter((s) => !names.has(s.name.toLowerCase())).map((s) => (
                  <button key={s.name} type="button" disabled={full} onClick={() => add({ name: s.name, level: 'intermediate', category: s.category })}
                    className="inline-flex min-h-8 items-center gap-1 rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-50"
                    aria-label={`Add ${s.name} from your resume`}>
                    <Plus className="h-3 w-3" aria-hidden="true" /> {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <h3 className="text-sm font-semibold text-foreground mb-1">Shown by your work on Forge</h3>
            <p className="text-xs text-muted-foreground mb-2">Problems the judge accepted, certificates you earned and projects you finished.</p>
            {evidence.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing yet — solve problems, finish a project or earn a certificate and it shows up here.</p>
            ) : (
              <ul className="flex flex-wrap gap-2" aria-label="Skills shown by your work">
                {practice.map((e) => (
                  <li key={`p-${e.skill}`} className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[13px] font-semibold text-primary">
                    <Code2 className="h-3.5 w-3.5" aria-hidden="true" /> {e.skill} · {e.amount} solved
                  </li>
                ))}
                {certs.map((e) => (
                  <li key={`c-${e.skill}-${e.amount}`} className="inline-flex items-center gap-1.5 rounded-full bg-learn/20 px-3 py-1 text-[13px] font-semibold text-reward-text">
                    <Award className="h-3.5 w-3.5" aria-hidden="true" /> {e.skill} · certificate
                  </li>
                ))}
                {projects.map((e, i) => (
                  <li key={`b-${e.skill}-${i}`} className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-3 py-1 text-[13px] font-semibold text-success-text">
                    <Hammer className="h-3.5 w-3.5" aria-hidden="true" /> {e.skill}{e.detail ? ` · ${e.detail}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {dirty && (
            <div
              role="status"
              className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-4 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-card px-4 py-3 shadow-[var(--shadow-card-hover)]"
            >
              <span className="text-xs font-semibold text-foreground">Unsaved skill changes</span>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(savedSkills)}>Undo</Button>
                <Button type="button" size="sm" onClick={() => save.mutate(draft)} disabled={save.isPending}>
                  {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />} Save skills
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
