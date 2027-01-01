import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { coursesService, type AdminLearningRoute, type AdminRouteProjectLink, type AdminSpellbookCard, type Course } from '../services/courses.service';
import { Link } from 'react-router-dom';
import { buildHavenAdminApi } from '../services/build-haven.service';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Plus, Pencil, Trash2, Loader2, Save, X, BookOpen, Image as ImageIcon, ListChecks, ShieldCheck } from 'lucide-react';
import { CourseLearningSettingsDialog } from '../components/CourseLearningSettingsDialog';
import { useConfirm } from '@/components/ConfirmDialog';
import { toast } from 'sonner';

const Courses = () => {
    const queryClient = useQueryClient();
    const { confirm, dialog: confirmDialog } = useConfirm();
    const [activeSection, setActiveSection] = useState<'courses' | 'routes' | 'spellbook'>('courses');
    const [learningCourse, setLearningCourse] = useState<Course | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showCreate, setShowCreate] = useState(false);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [form, setForm] = useState<Partial<Course>>({ 
        title: '', description: '', cover_image: '', difficulty_level: 'Beginner', 
        duration_days: 30, is_premium: false, is_published: false,
        price: null, currency: 'INR', is_individually_purchasable: false,
        route_id: null, track_order: null
    });

    const EMPTY_ROUTE_FORM: Partial<AdminLearningRoute> & { id?: string } = {
        slug: '',
        title: '',
        tagline: '',
        description: '',
        status: 'coming_soon',
        sort_order: 10,
        default_project_id: null,
        estimated_hours: 12,
        badge_label: '',
        overview_heading: '',
        overview_summary: '',
        projects_heading: '',
        projects_summary: '',
        primary_cta_label: 'Start Learning',
        continue_cta_label: 'Continue Learning',
        projects_cta_label: 'Browse Projects',
        safety_disclaimer: '',
        ui_config: {
            auto_expand_challenge: true,
            default_route_tab: 'curriculum',
            default_path_view: 'stepping',
            show_contract_tab: true,
            show_step_orbs: true,
            guest_badge_label: 'Free Chapter 1 preview',
        },
        projects: [],
    };

    const [routeForm, setRouteForm] = useState<Partial<AdminLearningRoute> & { id?: string }>(EMPTY_ROUTE_FORM);
    const [spellForm, setSpellForm] = useState<Partial<AdminSpellbookCard>>({
        slug: '', title: '', topic_tag: 'http', route_slug: 'backend', summary_md: '', code_snippet: '', sort_order: 10,
    });

    const { data: courses, isLoading } = useQuery({
        queryKey: ['admin-courses'],
        queryFn: coursesService.list,
    });

    const routesQuery = useQuery({
        queryKey: ['admin-routes'],
        queryFn: coursesService.listRoutes,
    });
    const routesList: AdminLearningRoute[] = Array.isArray(routesQuery.data) ? routesQuery.data : [];

    const spellbookQuery = useQuery({
        queryKey: ['admin-spellbook'],
        queryFn: coursesService.listSpellbook,
    });
    const spellbookList: AdminSpellbookCard[] = Array.isArray(spellbookQuery.data) ? spellbookQuery.data : [];

    const folioAccessQuery = useQuery({
        queryKey: ['admin-folio-access'],
        queryFn: coursesService.getFolioAccess,
    });
    const folioMode = folioAccessQuery.data?.mode ?? 'free';

    const challengesQuery = useQuery({
        queryKey: ['admin-build-challenges'],
        queryFn: buildHavenAdminApi.listChallenges,
    });
    const buildPrograms: any[] = challengesQuery.data?.challenges || [];

    const saveRouteMut = useMutation({
        mutationFn: (payload: Partial<AdminLearningRoute> & { id?: string }) =>
            payload.id ? coursesService.updateRoute(payload.id, payload) : coursesService.createRoute(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['admin-routes'] });
            toast.success('Route & linked projects saved');
            setRouteForm(EMPTY_ROUTE_FORM);
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const saveSpellMut = useMutation({
        mutationFn: (payload: Partial<AdminSpellbookCard>) => coursesService.upsertSpellbook(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['admin-spellbook'] });
            toast.success('Spellbook card saved');
            setSpellForm({ slug: '', title: '', topic_tag: 'http', route_slug: 'backend', summary_md: '', code_snippet: '', sort_order: 10 });
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const deleteSpellMut = useMutation({
        mutationFn: (slug: string) => coursesService.deleteSpellbook(slug),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['admin-spellbook'] });
            toast.success('Folio card deleted');
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const toggleFolioAccessMut = useMutation({
        mutationFn: (mode: 'free' | 'premium') => coursesService.updateFolioAccess(mode),
        onSuccess: (res) => {
            queryClient.invalidateQueries({ queryKey: ['admin-folio-access'] });
            toast.success(
                res.mode === 'premium'
                    ? 'Forge Folio set to Premium subscribers only'
                    : 'Forge Folio is now free for everyone'
            );
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const courseList: Course[] = Array.isArray(courses) ? courses : [];

    const createMut = useMutation({
        mutationFn: (data: Partial<Course>) => coursesService.create(data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
            toast.success('Course created successfully');
            setShowCreate(false);
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const updateMut = useMutation({
        mutationFn: ({ id, data }: { id: string; data: Partial<Course> }) => coursesService.update(id, data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
            toast.success('Course updated successfully');
            setEditingId(null);
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const deleteMut = useMutation({
        mutationFn: (id: string) => coursesService.delete(id),
        onSuccess: (_data, id) => {
            queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
            toast.success('Course deleted');
            setSelectedIds((prev) => prev.filter((i) => i !== id));
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const bulkDeleteMut = useMutation({
        mutationFn: (ids: string[]) => coursesService.bulkDelete(ids),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
            toast.success('Selected courses deleted successfully');
            setSelectedIds([]);
        },
        onError: (e: any) => toast.error(e.response?.data?.error || e.message),
    });

    const startEdit = (c: Course) => {
        setEditingId(c.id);
        setForm({
            title: c.title,
            description: c.description || '',
            cover_image: c.cover_image || '',
            difficulty_level: c.difficulty_level || 'Beginner',
            duration_days: c.duration_days || 30,
            is_premium: c.is_premium || false,
            is_published: c.is_published || false,
            price: c.price || null,
            currency: c.currency || 'INR',
            is_individually_purchasable: c.is_individually_purchasable || false,
            route_id: c.route_id || null,
            track_order: c.track_order ?? null,
        });
    };

    const resetForm = () => {
        setShowCreate(false);
        setEditingId(null);
        setForm({ title: '', description: '', cover_image: '', difficulty_level: 'Beginner', duration_days: 30, is_premium: false, is_published: false, price: null, currency: 'INR', is_individually_purchasable: false, route_id: null, track_order: null });
    };

    const handleSelectAll = (checked: boolean) => {
        if (checked) {
            setSelectedIds(courseList.map((c) => c.id));
        } else {
            setSelectedIds([]);
        }
    };

    const handleToggleSelect = (id: string) => {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    };

    return (
        <div className="space-y-6 pb-20">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Curriculum Studio</h2>
                    <p className="text-muted-foreground mt-1">Manage courses, engineering routes, and Forge Folio access &amp; pattern cards</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-lg border bg-card p-1">
                        {(['courses', 'routes', 'spellbook'] as const).map((sec) => (
                            <Button
                                key={sec}
                                size="sm"
                                variant={activeSection === sec ? 'default' : 'ghost'}
                                onClick={() => setActiveSection(sec)}
                                className="capitalize"
                            >
                                {sec === 'spellbook' ? 'Folio' : sec}
                            </Button>
                        ))}
                    </div>
                    {activeSection === 'courses' && (
                        <Button onClick={() => { setShowCreate(true); setForm({ title: '', description: '', cover_image: '', difficulty_level: 'Beginner', duration_days: 30, is_premium: false, is_published: false, price: null, currency: 'INR', is_individually_purchasable: false, route_id: null, track_order: null }); }}>
                            <Plus className="mr-2 h-4 w-4" /> New Course
                        </Button>
                    )}
                </div>
            </div>

            {activeSection === 'routes' && (
                <div className="grid gap-6 lg:grid-cols-[520px_minmax(0,1fr)] items-start">
                    <Card>
                        <CardHeader>
                            <CardTitle>{routeForm.id ? 'Edit Route & UX Controls' : 'Create Route'}</CardTitle>
                            <CardDescription>Control route copy, curriculum-first flow, IDE auto-expand behavior, and attached build projects</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label>Slug</Label>
                                    <Input value={routeForm.slug || ''} onChange={(e) => setRouteForm((s) => ({ ...s, slug: e.target.value }))} placeholder="backend" />
                                </div>
                                <div className="space-y-1">
                                    <Label>Badge Label</Label>
                                    <Input value={routeForm.badge_label || ''} onChange={(e) => setRouteForm((s) => ({ ...s, badge_label: e.target.value }))} placeholder="Active Route" />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <Label>Title</Label>
                                <Input value={routeForm.title || ''} onChange={(e) => setRouteForm((s) => ({ ...s, title: e.target.value }))} placeholder="Backend Engineering" />
                            </div>
                            <div className="space-y-1">
                                <Label>Tagline</Label>
                                <Input value={routeForm.tagline || ''} onChange={(e) => setRouteForm((s) => ({ ...s, tagline: e.target.value }))} placeholder="HTTP APIs, PostgreSQL..." />
                            </div>
                            <div className="space-y-1">
                                <Label>Description</Label>
                                <Textarea value={routeForm.description || ''} onChange={(e) => setRouteForm((s) => ({ ...s, description: e.target.value }))} rows={2} />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="space-y-1">
                                    <Label>Status</Label>
                                    <select
                                        className="w-full min-h-10 rounded-md border bg-background px-3 py-2 text-sm"
                                        value={routeForm.status || 'coming_soon'}
                                        onChange={(e) => setRouteForm((s) => ({ ...s, status: e.target.value as any }))}
                                    >
                                        <option value="active">active</option>
                                        <option value="coming_soon">coming_soon</option>
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <Label>Sort Order</Label>
                                    <Input type="number" value={routeForm.sort_order ?? 10} onChange={(e) => setRouteForm((s) => ({ ...s, sort_order: Number(e.target.value) || 0 }))} />
                                </div>
                                <div className="space-y-1">
                                    <Label>Est. Hours</Label>
                                    <Input type="number" value={routeForm.estimated_hours ?? 12} onChange={(e) => setRouteForm((s) => ({ ...s, estimated_hours: Number(e.target.value) || 0 }))} />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="space-y-1">
                                    <Label className="text-xs">Start CTA</Label>
                                    <Input value={routeForm.primary_cta_label || ''} onChange={(e) => setRouteForm((s) => ({ ...s, primary_cta_label: e.target.value }))} placeholder="Start Learning" />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Continue CTA</Label>
                                    <Input value={routeForm.continue_cta_label || ''} onChange={(e) => setRouteForm((s) => ({ ...s, continue_cta_label: e.target.value }))} placeholder="Continue Learning" />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Projects CTA</Label>
                                    <Input value={routeForm.projects_cta_label || ''} onChange={(e) => setRouteForm((s) => ({ ...s, projects_cta_label: e.target.value }))} placeholder="Browse Projects" />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-xs">Curriculum Heading</Label>
                                    <Input value={routeForm.overview_heading || ''} onChange={(e) => setRouteForm((s) => ({ ...s, overview_heading: e.target.value }))} placeholder="Backend Engineering Curriculum" />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Projects Section Heading</Label>
                                    <Input value={routeForm.projects_heading || ''} onChange={(e) => setRouteForm((s) => ({ ...s, projects_heading: e.target.value }))} placeholder="Projects in This Route" />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <Label className="text-xs">Curriculum Intro Summary</Label>
                                <Textarea value={routeForm.overview_summary || ''} onChange={(e) => setRouteForm((s) => ({ ...s, overview_summary: e.target.value }))} rows={2} />
                            </div>

                            <div className="space-y-1">
                                <Label className="text-xs">Projects Section Summary</Label>
                                <Textarea value={routeForm.projects_summary || ''} onChange={(e) => setRouteForm((s) => ({ ...s, projects_summary: e.target.value }))} rows={2} />
                            </div>

                            <div className="space-y-1">
                                <Label className="text-xs">Safety / Simulation Disclaimer (optional)</Label>
                                <Input value={routeForm.safety_disclaimer || ''} onChange={(e) => setRouteForm((s) => ({ ...s, safety_disclaimer: e.target.value }))} placeholder="Simulation sandbox · No real money..." />
                            </div>

                            {/* UX & Boot.dev Challenge IDE Behavior Controls */}
                            <div className="space-y-2.5 rounded-xl border bg-background/60 p-3">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    Route &amp; Challenge IDE Behavior
                                </p>
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="ui-auto-expand" className="text-xs cursor-pointer">
                                        Auto-expand Challenges to Fullscreen IDE on click
                                    </Label>
                                    <Switch
                                        id="ui-auto-expand"
                                        checked={routeForm.ui_config?.auto_expand_challenge !== false}
                                        onCheckedChange={(checked) =>
                                            setRouteForm((s) => ({
                                                ...s,
                                                ui_config: { ...(s.ui_config || {}), auto_expand_challenge: checked },
                                            }))
                                        }
                                    />
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="ui-contract-tab" className="text-xs cursor-pointer">
                                        Show API Contract tab in Challenge IDE
                                    </Label>
                                    <Switch
                                        id="ui-contract-tab"
                                        checked={routeForm.ui_config?.show_contract_tab !== false}
                                        onCheckedChange={(checked) =>
                                            setRouteForm((s) => ({
                                                ...s,
                                                ui_config: { ...(s.ui_config || {}), show_contract_tab: checked },
                                            }))
                                        }
                                    />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                    <div className="space-y-1">
                                        <Label className="text-xs">Default Tab</Label>
                                        <select
                                            className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
                                            value={routeForm.ui_config?.default_route_tab || 'curriculum'}
                                            onChange={(e) =>
                                                setRouteForm((s) => ({
                                                    ...s,
                                                    ui_config: { ...(s.ui_config || {}), default_route_tab: e.target.value as 'curriculum' | 'projects' },
                                                }))
                                            }
                                        >
                                            <option value="curriculum">Curriculum (Learn first)</option>
                                            <option value="projects">Projects tab</option>
                                        </select>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Default Path View</Label>
                                        <select
                                            className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
                                            value={routeForm.ui_config?.default_path_view || 'stepping'}
                                            onChange={(e) =>
                                                setRouteForm((s) => ({
                                                    ...s,
                                                    ui_config: { ...(s.ui_config || {}), default_path_view: e.target.value as 'stepping' | 'roadmap' | 'split' },
                                                }))
                                            }
                                        >
                                            <option value="stepping">Duolingo Stepping Path</option>
                                            <option value="roadmap">Roadmap Tree (roadmap.sh)</option>
                                            <option value="split">Side-by-Side Path + Tree</option>
                                        </select>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Guest Preview Badge</Label>
                                        <Input
                                            className="h-8 text-xs"
                                            value={routeForm.ui_config?.guest_badge_label ?? 'Free Chapter 1 preview'}
                                            onChange={(e) =>
                                                setRouteForm((s) => ({
                                                    ...s,
                                                    ui_config: { ...(s.ui_config || {}), guest_badge_label: e.target.value },
                                                }))
                                            }
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Multi-Project Route Attachments */}
                            <div className="space-y-2 rounded-xl border bg-background/60 p-3">
                                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    Projects Attached to This Route ({(routeForm.projects || []).length})
                                </Label>
                                <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                                    {buildPrograms.map((bp: any) => {
                                        const currentLinks: AdminRouteProjectLink[] = Array.isArray(routeForm.projects) ? routeForm.projects : [];
                                        const match = currentLinks.find((p) => p.program_id === bp.id);
                                        const checked = Boolean(match);
                                        return (
                                            <div key={bp.id} className="rounded-lg border bg-card p-2 space-y-2">
                                                <label className="flex items-center justify-between gap-2 text-xs font-medium cursor-pointer">
                                                    <span className="flex items-center gap-2 min-w-0">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={(e) => {
                                                                const next = e.target.checked
                                                                    ? [
                                                                          ...currentLinks,
                                                                          {
                                                                              program_id: bp.id,
                                                                              order_index: currentLinks.length + 1,
                                                                              is_primary: currentLinks.length === 0,
                                                                              recommended_after_course_order: 1,
                                                                          },
                                                                      ]
                                                                    : currentLinks.filter((x) => x.program_id !== bp.id);
                                                                const primary = next.find((x) => x.is_primary) || next[0];
                                                                setRouteForm((s) => ({
                                                                    ...s,
                                                                    default_project_id: primary?.program_id || null,
                                                                    projects: next,
                                                                }));
                                                            }}
                                                        />
                                                        <span className="truncate">{bp.title}</span>
                                                    </span>
                                                    <span className="text-muted-foreground shrink-0">{bp.slug}</span>
                                                </label>
                                                {checked && match && (
                                                    <div className="grid grid-cols-3 gap-2 text-xs">
                                                        <label className="flex items-center gap-1.5">
                                                            <input
                                                                type="radio"
                                                                name="primary-route-project"
                                                                checked={Boolean(match.is_primary)}
                                                                onChange={() =>
                                                                    setRouteForm((s) => ({
                                                                        ...s,
                                                                        default_project_id: bp.id,
                                                                        projects: (s.projects || []).map((x) => ({
                                                                            ...x,
                                                                            is_primary: x.program_id === bp.id,
                                                                        })),
                                                                    }))
                                                                }
                                                            />
                                                            Primary
                                                        </label>
                                                        <Input
                                                            type="number"
                                                            className="h-7 text-xs"
                                                            title="Display Order"
                                                            placeholder="Order"
                                                            value={match.order_index ?? 1}
                                                            onChange={(e) =>
                                                                setRouteForm((s) => ({
                                                                    ...s,
                                                                    projects: (s.projects || []).map((x) =>
                                                                        x.program_id === bp.id
                                                                            ? { ...x, order_index: Number(e.target.value) || 1 }
                                                                            : x
                                                                    ),
                                                                }))
                                                            }
                                                        />
                                                        <Input
                                                            type="number"
                                                            className="h-7 text-xs"
                                                            title="Recommend after Course #"
                                                            placeholder="After Unit #"
                                                            value={match.recommended_after_course_order ?? ''}
                                                            onChange={(e) =>
                                                                setRouteForm((s) => ({
                                                                    ...s,
                                                                    projects: (s.projects || []).map((x) =>
                                                                        x.program_id === bp.id
                                                                            ? {
                                                                                  ...x,
                                                                                  recommended_after_course_order: e.target.value
                                                                                      ? Number(e.target.value)
                                                                                      : null,
                                                                              }
                                                                            : x
                                                                    ),
                                                                }))
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="flex gap-2 pt-2">
                                <Button onClick={() => saveRouteMut.mutate(routeForm)} disabled={saveRouteMut.isPending || !routeForm.slug || !routeForm.title}>
                                    <Save className="mr-1.5 h-4 w-4" /> Save Route
                                </Button>
                                {routeForm.id && (
                                    <Button variant="outline" onClick={() => setRouteForm(EMPTY_ROUTE_FORM)}>
                                        New
                                    </Button>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader><CardTitle>Existing Routes ({routesList.length})</CardTitle></CardHeader>
                        <CardContent className="p-0">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Route</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Projects</TableHead>
                                        <TableHead className="text-right">Action</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {routesList.map((r) => {
                                        const projCount = Array.isArray(r.projects) && r.projects.length > 0 ? r.projects.length : (r.project_title ? 1 : 0);
                                        return (
                                            <TableRow key={r.id}>
                                                <TableCell>
                                                    <div className="font-semibold">{r.title}</div>
                                                    <div className="text-xs text-muted-foreground">{r.slug}</div>
                                                </TableCell>
                                                <TableCell>
                                                    <Badge variant={r.status === 'active' ? 'default' : 'secondary'}>{r.status}</Badge>
                                                </TableCell>
                                                <TableCell className="text-sm">
                                                    {projCount > 0 ? `${projCount} linked${r.project_title ? ` (${r.project_title})` : ''}` : '—'}
                                                </TableCell>
                                                <TableCell className="text-right space-x-1">
                                                    <Button size="sm" variant="outline" asChild>
                                                        <Link to={`/roadmap-builder?route=${encodeURIComponent(r.slug)}`}>Path &amp; Banners</Link>
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() =>
                                                            setRouteForm({
                                                                ...EMPTY_ROUTE_FORM,
                                                                ...r,
                                                                ui_config: {
                                                                    ...EMPTY_ROUTE_FORM.ui_config,
                                                                    ...(r.ui_config || {}),
                                                                },
                                                                projects:
                                                                    Array.isArray(r.projects) && r.projects.length > 0
                                                                        ? r.projects
                                                                        : r.default_project_id
                                                                        ? [
                                                                              {
                                                                                  program_id: r.default_project_id,
                                                                                  order_index: 1,
                                                                                  is_primary: true,
                                                                                  recommended_after_course_order: 1,
                                                                              },
                                                                          ]
                                                                        : [],
                                                            })
                                                        }
                                                    >
                                                        Edit
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </div>
            )}

            {activeSection === 'spellbook' && (
                <div className="space-y-6">
                    <Card>
                        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 space-y-0">
                            <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                    <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
                                    <CardTitle>Forge Folio Access Policy</CardTitle>
                                    <Badge variant={folioMode === 'free' ? 'secondary' : 'default'}>
                                        {folioMode === 'free' ? 'Free for everyone' : 'Premium only'}
                                    </Badge>
                                </div>
                                <CardDescription>
                                    Forge Folio merges engineering Pattern Cards, chapter Markdown notes, highlights, quiz reviews, and PDF export. Keep it free for everyone by default, or switch to Premium-only when gating behind paid subscriptions.
                                </CardDescription>
                            </div>
                            <div className="flex items-center gap-3 rounded-lg border bg-background px-4 py-2.5">
                                <div className="text-right">
                                    <Label htmlFor="folio-premium-switch" className="text-sm font-semibold cursor-pointer">
                                        Require Premium for Forge Folio
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        {folioMode === 'free'
                                            ? 'Currently free for every learner'
                                            : 'Restricted to active Pro/Plus subscribers'}
                                    </p>
                                </div>
                                <Switch
                                    id="folio-premium-switch"
                                    checked={folioMode === 'premium'}
                                    disabled={folioAccessQuery.isLoading || toggleFolioAccessMut.isPending}
                                    onCheckedChange={(checked) =>
                                        toggleFolioAccessMut.mutate(checked ? 'premium' : 'free')
                                    }
                                />
                            </div>
                        </CardHeader>
                    </Card>

                    <div className="grid gap-6 lg:grid-cols-[420px_minmax(0,1fr)]">
                        <Card>
                            <CardHeader>
                                <CardTitle>Save Folio Pattern Card</CardTitle>
                                <CardDescription>Cards unlock automatically as students clear chapters and stages</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label>Slug</Label>
                                        <Input value={spellForm.slug || ''} onChange={(e) => setSpellForm((s) => ({ ...s, slug: e.target.value }))} placeholder="idempotency-unique" />
                                    </div>
                                    <div className="space-y-1">
                                        <Label>Topic Tag</Label>
                                        <Input value={spellForm.topic_tag || ''} onChange={(e) => setSpellForm((s) => ({ ...s, topic_tag: e.target.value }))} placeholder="concurrency" />
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <Label>Title</Label>
                                    <Input value={spellForm.title || ''} onChange={(e) => setSpellForm((s) => ({ ...s, title: e.target.value }))} placeholder="Atomic Idempotency Constraint" />
                                </div>
                                <div className="space-y-1">
                                    <Label>Summary (Markdown)</Label>
                                    <Textarea value={spellForm.summary_md || ''} onChange={(e) => setSpellForm((s) => ({ ...s, summary_md: e.target.value }))} rows={3} />
                                </div>
                                <div className="space-y-1">
                                    <Label>Code Snippet</Label>
                                    <Textarea value={spellForm.code_snippet || ''} onChange={(e) => setSpellForm((s) => ({ ...s, code_snippet: e.target.value }))} rows={4} className="font-mono text-xs" />
                                </div>
                                <Button onClick={() => saveSpellMut.mutate(spellForm)} disabled={saveSpellMut.isPending || !spellForm.slug || !spellForm.title || !spellForm.summary_md}>
                                    <Save className="mr-1.5 h-4 w-4" /> Save Card
                                </Button>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader><CardTitle>Forge Folio Cards ({spellbookList.length})</CardTitle></CardHeader>
                            <CardContent className="p-0">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Card</TableHead>
                                            <TableHead>Topic</TableHead>
                                            <TableHead className="text-right">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {spellbookList.map((card) => (
                                            <TableRow key={card.id || card.slug}>
                                                <TableCell>
                                                    <div className="font-semibold">{card.title}</div>
                                                    <div className="text-xs text-muted-foreground">{card.slug}</div>
                                                </TableCell>
                                                <TableCell><Badge variant="outline">{card.topic_tag}</Badge></TableCell>
                                                <TableCell className="text-right space-x-1">
                                                    <Button size="sm" variant="ghost" onClick={() => setSpellForm(card)}>Edit</Button>
                                                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => deleteSpellMut.mutate(card.slug)}>Delete</Button>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            )}

            {activeSection === 'courses' && (
                <>

            {(showCreate || editingId) && (
                <Card className="border-0 shadow-lg ring-1 ring-primary/20 animate-scale-in">
                    <CardHeader className="bg-primary/5 border-b border-border/50 pb-4">
                        <CardTitle>{editingId ? 'Edit Course Configuration' : 'Create New Course'}</CardTitle>
                        <CardDescription>Set metadata, cover image, and pricing details</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                            <div className="space-y-1.5 md:col-span-2">
                                <Label>Course Title</Label>
                                <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Complete React Developer in 2026" className="text-lg font-medium" />
                            </div>
                            <div className="space-y-1.5 md:col-span-2">
                                <Label>Description</Label>
                                <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="A comprehensive learning path..." rows={3} />
                            </div>
                            
                            <div className="space-y-1.5">
                                <Label>Cover Image URL</Label>
                                <div className="flex gap-2">
                                    <div className="relative flex-1">
                                        <ImageIcon className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <Input value={form.cover_image} onChange={(e) => setForm({ ...form, cover_image: e.target.value })} placeholder="https://..." className="pl-9" />
                                    </div>
                                    {form.cover_image && (
                                        <div className="w-10 h-10 rounded overflow-hidden shrink-0 border">
                                            <img src={form.cover_image} className="w-full h-full object-cover" alt="Preview" />
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Difficulty Level</Label>
                                <Input value={form.difficulty_level} onChange={(e) => setForm({ ...form, difficulty_level: e.target.value })} placeholder="Beginner, Intermediate, Advanced" />
                            </div>
                            
                            <div className="space-y-1.5">
                                <Label>Duration (Days)</Label>
                                <Input type="number" value={form.duration_days} onChange={(e) => setForm({ ...form, duration_days: parseInt(e.target.value) || 0 })} placeholder="30" />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Engineering Route</Label>
                                <select
                                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                    value={form.route_id || ''}
                                    onChange={(e) => setForm({ ...form, route_id: e.target.value || null })}
                                >
                                    <option value="">Standalone (No Route)</option>
                                    {routesList.map((r) => (
                                        <option key={r.id} value={r.id}>{r.title} ({r.status})</option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Order Inside Route</Label>
                                <Input type="number" value={form.track_order ?? ''} onChange={(e) => setForm({ ...form, track_order: e.target.value ? Number(e.target.value) : null })} placeholder="1" />
                            </div>
                            
                            <div className="flex flex-col gap-4 mt-4 md:col-span-2">
                                <div className="flex flex-wrap items-center gap-6">
                                    <div className="flex items-center gap-2">
                                        <Switch checked={form.is_premium} onCheckedChange={(c) => setForm({ ...form, is_premium: c })} />
                                        <Label>Premium (Paid via Subscription)</Label>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Switch checked={form.is_published} onCheckedChange={(c) => setForm({ ...form, is_published: c })} />
                                        <Label>Published (Public)</Label>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Switch checked={form.is_individually_purchasable} onCheckedChange={(c) => setForm({ ...form, is_individually_purchasable: c })} />
                                        <Label>Individually Purchasable</Label>
                                    </div>
                                </div>
                                {form.is_individually_purchasable && (
                                    <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl border bg-secondary/20">
                                        <div className="flex-1 space-y-1.5">
                                            <Label>Price (in paise/cents)</Label>
                                            <Input type="number" value={form.price || ''} onChange={(e) => setForm({ ...form, price: e.target.value ? parseInt(e.target.value) : null })} placeholder="e.g. 49900 for ₹499" />
                                            <p className="text-xs text-muted-foreground">Amount in smallest currency unit (e.g. 49900 = ₹499.00)</p>
                                        </div>
                                        <div className="w-full sm:w-1/3 space-y-1.5">
                                            <Label>Currency</Label>
                                            <Input value={form.currency || 'INR'} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} placeholder="INR" />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="flex gap-2 mt-8 justify-end">
                            <Button variant="outline" onClick={resetForm}>
                                <X className="mr-1 h-4 w-4" /> Cancel
                            </Button>
                            <Button disabled={createMut.isPending || updateMut.isPending}
                                onClick={() => editingId ? updateMut.mutate({ id: editingId, data: form }) : createMut.mutate(form)}
                            >
                                <Save className="mr-1 h-4 w-4" /> {editingId ? 'Save Changes' : 'Create Course'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {selectedIds.length > 0 && (
                <div className="flex items-center justify-between p-4 rounded-lg bg-destructive/10 border border-destructive/20 animate-fade-in">
                    <span className="text-sm font-semibold text-destructive">
                        {selectedIds.length} course(s) selected
                    </span>
                    <Button
                        variant="destructive"
                        size="sm"
                        disabled={bulkDeleteMut.isPending}
                        onClick={async () => {
                            if (await confirm({
                                title: `Delete ${selectedIds.length} course(s)?`,
                                description: 'This action cannot be undone.',
                                confirmLabel: 'Delete courses',
                                variant: 'destructive',
                            })) {
                                bulkDeleteMut.mutate(selectedIds);
                            }
                        }}
                    >
                        <Trash2 className="mr-2 h-4 w-4" /> Delete Selected ({selectedIds.length})
                    </Button>
                </div>
            )}

            <Card className="border-0 shadow-md">
                <CardContent className="p-0">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[40px] px-4">
                                    <input
                                        type="checkbox"
                                        className="h-4 w-4 rounded cursor-pointer"
                                        checked={courseList.length > 0 && selectedIds.length === courseList.length}
                                        onChange={(e) => handleSelectAll(e.target.checked)}
                                    />
                                </TableHead>
                                <TableHead className="w-[300px]">Course</TableHead>
                                <TableHead>Difficulty & Duration</TableHead>
                                <TableHead>Access</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                <TableRow><TableCell colSpan={6} className="h-24 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto" /></TableCell></TableRow>
                            ) : !courseList.length ? (
                                <TableRow><TableCell colSpan={6} className="h-24 text-center text-muted-foreground">No courses found. Create one above.</TableCell></TableRow>
                            ) : (
                                courseList.map((c) => {
                                    const isSelected = selectedIds.includes(c.id);
                                    return (
                                        <TableRow key={c.id} className={`group ${isSelected ? 'bg-muted/50' : ''}`}>
                                            <TableCell className="px-4">
                                                <input
                                                    type="checkbox"
                                                    className="h-4 w-4 rounded cursor-pointer"
                                                    checked={isSelected}
                                                    onChange={() => handleToggleSelect(c.id)}
                                                />
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-md bg-secondary flex items-center justify-center shrink-0 overflow-hidden border">
                                                        {c.cover_image ? <img src={c.cover_image} alt={c.title} className="w-full h-full object-cover" /> : <BookOpen className="w-5 h-5 text-muted-foreground" />}
                                                    </div>
                                                    <div>
                                                        <div className="font-semibold">{c.title}</div>
                                                        <div className="text-xs text-muted-foreground truncate max-w-[200px]">{c.description || 'No description'}</div>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-col gap-1">
                                                    <span className="text-sm">{c.difficulty_level || 'Beginner'}</span>
                                                    <span className="text-xs text-muted-foreground">{c.duration_days ? `${c.duration_days} days` : 'Flexible'}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                {c.is_premium ? (
                                                    <Badge variant="default" className="bg-amber-500 hover:bg-amber-600">Premium</Badge>
                                                ) : (
                                                    <Badge variant="outline">Free</Badge>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                {c.is_published ? (
                                                    <Badge variant="default" className="bg-emerald-500 hover:bg-emerald-600">Published</Badge>
                                                ) : (
                                                    <Badge variant="secondary">Draft</Badge>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex justify-end gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                                                    <Button variant="ghost" size="icon" title="Learning settings" aria-label={`Learning settings for ${c.title}`} onClick={() => setLearningCourse(c)}><ListChecks className="h-4 w-4" /></Button>
                                                    <Button variant="ghost" size="icon" title="Edit Metadata" aria-label={`Edit ${c.title}`} onClick={() => startEdit(c)}><Pencil className="h-4 w-4" /></Button>
                                                    <Button variant="ghost" size="icon" aria-label={`Delete ${c.title}`} className="text-destructive hover:text-destructive"
                                                        onClick={async () => {
                                                            if (await confirm({
                                                                title: 'Delete course?',
                                                                description: `Delete "${c.title}"? This action cannot be undone.`,
                                                                confirmLabel: 'Delete',
                                                                variant: 'destructive',
                                                            })) deleteMut.mutate(c.id);
                                                        }}
                                                    ><Trash2 className="h-4 w-4" /></Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
                </>
            )}
            <CourseLearningSettingsDialog course={learningCourse} courses={courses || []} onClose={() => setLearningCourse(null)} />
            {confirmDialog}
        </div>
    );
};

export default Courses;
