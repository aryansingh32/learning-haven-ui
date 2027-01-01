import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Eye,
  GitBranch,
  GripVertical,
  Loader2,
  Megaphone,
  Plus,
  Route,
  Save,
  Trash2,
} from 'lucide-react';
import api from '../services/api';
import {
  coursesService,
  type AdminRouteBanner,
  type AdminRouteNode,
} from '../services/courses.service';
import { chaptersAdminService } from '../services/chapters.service';
import { buildHavenAdminApi } from '../services/build-haven.service';
import { toast } from 'sonner';

const EMPTY_NODE_FORM: Partial<AdminRouteNode> = {
  parent_node_id: null,
  unit_label: 'Unit 1 · Foundations',
  node_kind: 'roadmap_topic',
  title: '',
  subtitle: '',
  description_md: '',
  icon_name: 'sparkles',
  accent_tone: 'primary',
  layout_lane: 'auto',
  order_index: 10,
  linked_course_id: null,
  linked_chapter_id: null,
  linked_program_id: null,
  linked_stage_number: null,
  custom_url: '',
  click_behavior: 'inspector',
  resources_json: [],
  is_published: true,
};

const EMPTY_BANNER_FORM: Partial<AdminRouteBanner> = {
  title: '',
  body: '',
  badge_label: '',
  tone: 'info',
  placement: 'top',
  cta_label: '',
  cta_action_type: 'none',
  cta_target: '',
  order_index: 1,
  is_active: true,
};

function SortableCourseItem({ id, title, type, items_count = 0, status }: any) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-card border rounded-lg p-4 flex items-center justify-between shadow-sm transition-shadow ${
        isDragging ? 'shadow-md border-primary' : 'hover:border-primary/50'
      }`}
    >
      <div className="flex items-center gap-4">
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-primary"
        >
          <GripVertical className="w-5 h-5" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-sm">{title}</h3>
            <Badge variant={type === 'path' ? 'default' : 'outline'} className="text-xs font-medium">
              {type || 'Course'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1">{items_count} items inside</p>
        </div>
      </div>
      <Badge variant="outline">{status}</Badge>
    </div>
  );
}

export default function VisualRoadmapBuilder() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialRouteSlug = searchParams.get('route') || 'backend';

  const [studioTab, setStudioTab] = useState<'stepping' | 'banners' | 'catalog'>('stepping');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [nodeForm, setNodeForm] = useState<Partial<AdminRouteNode>>(EMPTY_NODE_FORM);
  const [resourcesText, setResourcesText] = useState('[]');
  const [bannerForm, setBannerForm] = useState<Partial<AdminRouteBanner>>(EMPTY_BANNER_FORM);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Catalog course ordering state (preserved)
  const [courseOrderItems, setCourseOrderItems] = useState<any[]>([]);
  const [isSavingCatalog, setIsSavingCatalog] = useState(false);

  const routesQuery = useQuery({
    queryKey: ['admin-routes'],
    queryFn: coursesService.listRoutes,
  });
  const routesList = useMemo(() => routesQuery.data ?? [], [routesQuery.data]);

  useEffect(() => {
    if (!routesList.length) return;
    if (!selectedRouteId) {
      const match = routesList.find((r) => r.slug === initialRouteSlug) || routesList[0];
      if (match) setSelectedRouteId(match.id);
    }
  }, [routesList, selectedRouteId, initialRouteSlug]);

  const selectedRoute = useMemo(
    () => routesList.find((r) => r.id === selectedRouteId) || null,
    [routesList, selectedRouteId]
  );

  const coursesQuery = useQuery({
    queryKey: ['admin-courses'],
    queryFn: coursesService.list,
  });
  const allCourses = useMemo(() => coursesQuery.data ?? [], [coursesQuery.data]);

  useEffect(() => {
    if (Array.isArray(coursesQuery.data)) {
      setCourseOrderItems(coursesQuery.data);
    }
  }, [coursesQuery.data]);

  const selectedCourseChaptersQuery = useQuery({
    queryKey: ['admin-chapters', nodeForm.linked_course_id],
    queryFn: () => chaptersAdminService.list(nodeForm.linked_course_id!),
    enabled: Boolean(nodeForm.linked_course_id),
  });
  const availableChapters = selectedCourseChaptersQuery.data || [];

  const buildProgramsQuery = useQuery({
    queryKey: ['admin-build-challenges'],
    queryFn: buildHavenAdminApi.listChallenges,
  });
  const buildPrograms = buildProgramsQuery.data?.challenges || [];

  const nodesQuery = useQuery({
    queryKey: ['admin-route-nodes', selectedRouteId],
    queryFn: () => coursesService.listRouteNodes(selectedRouteId),
    enabled: Boolean(selectedRouteId),
  });
  const nodes = nodesQuery.data || [];

  const bannersQuery = useQuery({
    queryKey: ['admin-route-banners', selectedRouteId],
    queryFn: () => coursesService.listRouteBanners(selectedRouteId),
    enabled: Boolean(selectedRouteId),
  });
  const banners = bannersQuery.data || [];

  const saveNodeMut = useMutation({
    mutationFn: (payload: Partial<AdminRouteNode>) => {
      let parsedResources = [];
      try {
        parsedResources = JSON.parse(resourcesText || '[]');
      } catch {
        throw new Error('Resources JSON must be a valid array');
      }
      return coursesService.upsertRouteNode(selectedRouteId, {
        ...payload,
        resources_json: Array.isArray(parsedResources) ? parsedResources : [],
      });
    },
    onSuccess: () => {
      toast.success('Stepping path node saved');
      void qc.invalidateQueries({ queryKey: ['admin-route-nodes', selectedRouteId] });
      setNodeForm(EMPTY_NODE_FORM);
      setResourcesText('[]');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || err?.message || 'Failed to save node'),
  });

  const deleteNodeMut = useMutation({
    mutationFn: (nodeId: string) => coursesService.deleteRouteNode(nodeId),
    onSuccess: () => {
      toast.success('Node deleted');
      void qc.invalidateQueries({ queryKey: ['admin-route-nodes', selectedRouteId] });
      if (nodeForm.id) {
        setNodeForm(EMPTY_NODE_FORM);
        setResourcesText('[]');
      }
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || err?.message),
  });

  const saveBannerMut = useMutation({
    mutationFn: (payload: Partial<AdminRouteBanner>) => coursesService.upsertRouteBanner(selectedRouteId, payload),
    onSuccess: () => {
      toast.success('Route banner saved');
      void qc.invalidateQueries({ queryKey: ['admin-route-banners', selectedRouteId] });
      setBannerForm(EMPTY_BANNER_FORM);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || err?.message),
  });

  const deleteBannerMut = useMutation({
    mutationFn: (bannerId: string) => coursesService.deleteRouteBanner(bannerId),
    onSuccess: () => {
      toast.success('Banner removed');
      void qc.invalidateQueries({ queryKey: ['admin-route-banners', selectedRouteId] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || err?.message),
  });

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function handleCourseDragEnd(event: any) {
    const { active, over } = event;
    if (active.id !== over?.id) {
      setCourseOrderItems((items) => {
        const oldIndex = items.findIndex((i) => i.id === active.id);
        const newIndex = items.findIndex((i) => i.id === over.id);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  }

  const handleSaveCatalogOrder = async () => {
    try {
      setIsSavingCatalog(true);
      const reordered = courseOrderItems.map((item, idx) => ({ id: item.id, order_index: idx }));
      await api.put('/admin/courses/reorder', { courses: reordered });
      toast.success('Catalog course order saved!');
    } catch {
      toast.error('Failed to save catalog order');
    } finally {
      setIsSavingCatalog(false);
    }
  };

  if (routesQuery.isLoading || coursesQuery.isLoading) {
    return (
      <div className="flex justify-center p-20">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const trunkNodes = nodes.filter((n) => !n.parent_node_id);

  return (
    <div className="space-y-6 pb-16 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Visual Roadmap &amp; Stepping Path Studio</h2>
          <p className="text-muted-foreground mt-1">
            Configure Duolingo stepping nodes, roadmap.sh topic trees, linked chapters/projects, and route banners directly from Postgres.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select route to configure"
            className="rounded-md border bg-background px-3 py-2 text-sm font-medium"
            value={selectedRouteId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedRouteId(id);
              const found = routesList.find((r) => r.id === id);
              if (found) setSearchParams({ route: found.slug });
              setNodeForm(EMPTY_NODE_FORM);
              setBannerForm(EMPTY_BANNER_FORM);
            }}
          >
            {routesList.map((r) => (
              <option key={r.id} value={r.id}>
                Route: {r.title} ({r.slug})
              </option>
            ))}
          </select>

          <Button variant="outline" onClick={() => setPreviewOpen((v) => !v)}>
            <Eye className="w-4 h-4 mr-2" />
            {previewOpen ? 'Hide Preview' : 'Live Path Preview'}
          </Button>
        </div>
      </div>

      {/* Studio Mode Selector */}
      <div className="flex flex-wrap gap-2">
        <Button
          variant={studioTab === 'stepping' ? 'default' : 'outline'}
          onClick={() => setStudioTab('stepping')}
        >
          <Route className="w-4 h-4 mr-2" />
          Stepping Path &amp; Roadmap Nodes ({nodes.length})
        </Button>
        <Button
          variant={studioTab === 'banners' ? 'default' : 'outline'}
          onClick={() => setStudioTab('banners')}
        >
          <Megaphone className="w-4 h-4 mr-2" />
          Route Banners ({banners.length})
        </Button>
        <Button
          variant={studioTab === 'catalog' ? 'default' : 'outline'}
          onClick={() => setStudioTab('catalog')}
        >
          <GitBranch className="w-4 h-4 mr-2" />
          Catalog Course Order
        </Button>
      </div>

      {/* Live Preview Panel */}
      {previewOpen && selectedRoute && (
        <Card className="border-primary/30 bg-muted/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Interactive Trunk &amp; Branch Preview · {selectedRoute.title}</CardTitle>
            <CardDescription>
              Banners ({banners.filter((b) => b.is_active).length} active) · Trunk stops ({trunkNodes.length}) · Subtopic branches ({nodes.length - trunkNodes.length})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {banners.filter((b) => b.is_active).map((b) => (
              <div key={b.id} className="rounded-xl border border-primary/30 bg-background px-4 py-2.5 flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-primary">[{b.placement} · {b.tone}]</span>{' '}
                  <span className="font-semibold text-sm">{b.title}</span>
                </div>
                {b.cta_label && <Badge variant="secondary">{b.cta_label}</Badge>}
              </div>
            ))}
            <div className="space-y-3">
              {trunkNodes.map((n, i) => {
                const children = nodes.filter((c) => c.parent_node_id === n.id);
                return (
                  <div key={n.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
                    <Badge>{i + 1}</Badge>
                    <div className="min-w-[200px]">
                      <p className="font-semibold text-sm">{n.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {n.node_kind} · {n.unit_label || 'Main'} · click: {n.click_behavior}
                      </p>
                    </div>
                    {children.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 ml-auto">
                        {children.map((ch) => (
                          <Badge key={ch.id} variant="outline">
                            ↳ {ch.title}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 1: Stepping Path & roadmap.sh Nodes CRUD */}
      {studioTab === 'stepping' && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[460px_minmax(0,1fr)] items-start">
          <Card>
            <CardHeader>
              <CardTitle>{nodeForm.id ? 'Edit Path / Roadmap Node' : 'Add Path or Roadmap Node'}</CardTitle>
              <CardDescription>
                Add topics, chapters, courses, projects, banners, or custom links. Set a Parent Node to branch subtopics like roadmap.sh.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Node Type</Label>
                  <select
                    className="w-full min-h-11 rounded-md border bg-background px-2.5 py-2 text-sm"
                    value={nodeForm.node_kind || 'roadmap_topic'}
                    onChange={(e) => setNodeForm((s) => ({ ...s, node_kind: e.target.value as any }))}
                  >
                    <option value="roadmap_topic">roadmap_topic (roadmap.sh)</option>
                    <option value="chapter">chapter</option>
                    <option value="course">course</option>
                    <option value="project">project</option>
                    <option value="banner">banner</option>
                    <option value="custom">custom</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Click Behavior</Label>
                  <select
                    className="w-full min-h-11 rounded-md border bg-background px-2.5 py-2 text-sm"
                    value={nodeForm.click_behavior || 'inspector'}
                    onChange={(e) => setNodeForm((s) => ({ ...s, click_behavior: e.target.value as any }))}
                  >
                    <option value="inspector">Open Topic Drawer</option>
                    <option value="navigate">Jump to Linked Target</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Title</Label>
                <Input
                  value={nodeForm.title || ''}
                  onChange={(e) => setNodeForm((s) => ({ ...s, title: e.target.value }))}
                  placeholder="HTTP Validation & Status Contracts"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Unit Group Label</Label>
                  <Input
                    value={nodeForm.unit_label || ''}
                    onChange={(e) => setNodeForm((s) => ({ ...s, unit_label: e.target.value }))}
                    placeholder="Unit 1 · HTTP Foundations"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Subtitle / Badge</Label>
                  <Input
                    value={nodeForm.subtitle || ''}
                    onChange={(e) => setNodeForm((s) => ({ ...s, subtitle: e.target.value }))}
                    placeholder="Chapter 1 · Free"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Icon</Label>
                  <select
                    className="w-full min-h-10 rounded-md border bg-background px-2 py-2 text-xs"
                    value={nodeForm.icon_name || 'sparkles'}
                    onChange={(e) => setNodeForm((s) => ({ ...s, icon_name: e.target.value }))}
                  >
                    {['sparkles', 'book', 'server', 'database', 'zap', 'hammer', 'shield', 'layers', 'code', 'terminal', 'rocket', 'map', 'git'].map((ic) => (
                      <option key={ic} value={ic}>{ic}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Duolingo Lane</Label>
                  <select
                    className="w-full min-h-10 rounded-md border bg-background px-2 py-2 text-xs"
                    value={nodeForm.layout_lane || 'auto'}
                    onChange={(e) => setNodeForm((s) => ({ ...s, layout_lane: e.target.value as any }))}
                  >
                    <option value="auto">Auto wave</option>
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Order</Label>
                  <Input
                    type="number"
                    value={nodeForm.order_index ?? 10}
                    onChange={(e) => setNodeForm((s) => ({ ...s, order_index: Number(e.target.value) || 0 }))}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Parent Node (optional — makes this a roadmap.sh branch)</Label>
                <select
                  className="w-full min-h-10 rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={nodeForm.parent_node_id || ''}
                  onChange={(e) => setNodeForm((s) => ({ ...s, parent_node_id: e.target.value || null }))}
                >
                  <option value="">None (Main Trunk Node)</option>
                  {trunkNodes
                    .filter((n) => n.id !== nodeForm.id)
                    .map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title}
                      </option>
                    ))}
                </select>
              </div>

              {/* Action Links */}
              <div className="space-y-2.5 rounded-xl border bg-muted/20 p-3">
                <p className="text-xs font-semibold text-muted-foreground">Link Target (Course, Chapter, Project, or Custom URL)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Linked Course</Label>
                    <select
                      className="w-full rounded-md border bg-background px-2 py-1.5 text-xs"
                      value={nodeForm.linked_course_id || ''}
                      onChange={(e) =>
                        setNodeForm((s) => ({
                          ...s,
                          linked_course_id: e.target.value || null,
                          linked_chapter_id: null,
                        }))
                      }
                    >
                      <option value="">None</option>
                      {allCourses.map((c) => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Linked Chapter</Label>
                    <select
                      className="w-full rounded-md border bg-background px-2 py-1.5 text-xs"
                      disabled={!nodeForm.linked_course_id}
                      value={nodeForm.linked_chapter_id || ''}
                      onChange={(e) => setNodeForm((s) => ({ ...s, linked_chapter_id: e.target.value || null }))}
                    >
                      <option value="">None</option>
                      {availableChapters.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          Ch {ch.chapter_number}: {ch.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-xs">Linked Build Project</Label>
                    <select
                      className="w-full rounded-md border bg-background px-2 py-1.5 text-xs"
                      value={nodeForm.linked_program_id || ''}
                      onChange={(e) => setNodeForm((s) => ({ ...s, linked_program_id: e.target.value || null }))}
                    >
                      <option value="">None</option>
                      {buildPrograms.map((bp: any) => (
                        <option key={bp.id} value={bp.id}>{bp.title}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Stage #</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs"
                      value={nodeForm.linked_stage_number ?? ''}
                      onChange={(e) =>
                        setNodeForm((s) => ({
                          ...s,
                          linked_stage_number: e.target.value ? Number(e.target.value) : null,
                        }))
                      }
                      placeholder="1"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Custom URL / Internal Link</Label>
                  <Input
                    className="h-8 text-xs"
                    value={nodeForm.custom_url || ''}
                    onChange={(e) => setNodeForm((s) => ({ ...s, custom_url: e.target.value }))}
                    placeholder="/topics or https://..."
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Study Guide / Description (Markdown)</Label>
                <Textarea
                  rows={3}
                  value={nodeForm.description_md || ''}
                  onChange={(e) => setNodeForm((s) => ({ ...s, description_md: e.target.value }))}
                  placeholder="Markdown notes rendered when learner opens this topic node..."
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Resource Links JSON ([{"{"}"label","url","kind"{"}"}])</Label>
                <Textarea
                  rows={2}
                  className="font-mono text-xs"
                  value={resourcesText}
                  onChange={(e) => setResourcesText(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <Switch
                    checked={nodeForm.is_published !== false}
                    onCheckedChange={(checked) => setNodeForm((s) => ({ ...s, is_published: checked }))}
                  />
                  Published on route
                </label>

                <div className="flex gap-2">
                  {nodeForm.id && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setNodeForm(EMPTY_NODE_FORM);
                        setResourcesText('[]');
                      }}
                    >
                      New
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={() => saveNodeMut.mutate(nodeForm)}
                    disabled={saveNodeMut.isPending || !selectedRouteId || !nodeForm.title?.trim()}
                  >
                    <Save className="w-4 h-4 mr-1.5" /> Save Node
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Route Path Nodes ({nodes.length})</CardTitle>
              <CardDescription>Click Edit on any trunk or branch node to update its links or order.</CardDescription>
            </CardHeader>
            <CardContent className="p-0 divide-y">
              {nodes.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No custom nodes saved for this route yet. Add your first node on the left.
                </div>
              ) : (
                nodes.map((node) => (
                  <div key={node.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">#{node.order_index}</Badge>
                        <Badge variant="secondary">{node.node_kind}</Badge>
                        {node.parent_node_id && <Badge variant="outline">Branch</Badge>}
                        {!node.is_published && <Badge variant="destructive">Draft</Badge>}
                      </div>
                      <p className="font-semibold text-sm truncate">{node.title}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {node.unit_label || 'Main'}
                        {node.linked_chapter_title ? ` · Ch: ${node.linked_chapter_title}` : ''}
                        {node.linked_project_title ? ` · Project: ${node.linked_project_title}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setNodeForm(node);
                          setResourcesText(JSON.stringify(node.resources_json || [], null, 2));
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => deleteNodeMut.mutate(node.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: Route Banners Manager */}
      {studioTab === 'banners' && (
        <div className="grid gap-6 lg:grid-cols-[440px_minmax(0,1fr)] items-start">
          <Card>
            <CardHeader>
              <CardTitle>{bannerForm.id ? 'Edit Route Banner' : 'Create Route Banner'}</CardTitle>
              <CardDescription>
                Run announcements, cohort CTAs, milestone notices, or project prompts directly inside any route.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Title</Label>
                <Input
                  value={bannerForm.title || ''}
                  onChange={(e) => setBannerForm((s) => ({ ...s, title: e.target.value }))}
                  placeholder="Try Chapter 1 free before starting the payments lab"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Body Copy</Label>
                <Textarea
                  rows={2}
                  value={bannerForm.body || ''}
                  onChange={(e) => setBannerForm((s) => ({ ...s, body: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Badge Label</Label>
                  <Input
                    value={bannerForm.badge_label || ''}
                    onChange={(e) => setBannerForm((s) => ({ ...s, badge_label: e.target.value }))}
                    placeholder="Guided Path"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Tone</Label>
                  <select
                    className="w-full rounded-md border bg-background px-2 py-2 text-xs"
                    value={bannerForm.tone || 'info'}
                    onChange={(e) => setBannerForm((s) => ({ ...s, tone: e.target.value as any }))}
                  >
                    <option value="info">info</option>
                    <option value="reward">reward</option>
                    <option value="success">success</option>
                    <option value="warning">warning</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Placement</Label>
                  <select
                    className="w-full rounded-md border bg-background px-2 py-2 text-xs"
                    value={bannerForm.placement || 'top'}
                    onChange={(e) => setBannerForm((s) => ({ ...s, placement: e.target.value as any }))}
                  >
                    <option value="top">Top of Route</option>
                    <option value="between_sections">Below Path</option>
                    <option value="before_projects">Projects Tab Top</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">CTA Button Text</Label>
                  <Input
                    value={bannerForm.cta_label || ''}
                    onChange={(e) => setBannerForm((s) => ({ ...s, cta_label: e.target.value }))}
                    placeholder="Open Chapter 1"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">CTA Action</Label>
                  <select
                    className="w-full rounded-md border bg-background px-2 py-2 text-xs"
                    value={bannerForm.cta_action_type || 'none'}
                    onChange={(e) => setBannerForm((s) => ({ ...s, cta_action_type: e.target.value as any }))}
                  >
                    <option value="none">None</option>
                    <option value="chapter">Open Chapter ID</option>
                    <option value="course">Open Course Slug/ID</option>
                    <option value="project">Open Project Slug</option>
                    <option value="tab_projects">Switch to Projects Tab</option>
                    <option value="url">Open URL / Path</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-xs">CTA Target (Chapter UUID, Slug, or URL)</Label>
                  <Input
                    value={bannerForm.cta_target || ''}
                    onChange={(e) => setBannerForm((s) => ({ ...s, cta_target: e.target.value }))}
                    placeholder="31000000-... or simulated-payments or /topics"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Order</Label>
                  <Input
                    type="number"
                    value={bannerForm.order_index ?? 1}
                    onChange={(e) => setBannerForm((s) => ({ ...s, order_index: Number(e.target.value) || 1 }))}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <Switch
                    checked={bannerForm.is_active !== false}
                    onCheckedChange={(checked) => setBannerForm((s) => ({ ...s, is_active: checked }))}
                  />
                  Banner active
                </label>
                <div className="flex gap-2">
                  {bannerForm.id && (
                    <Button variant="outline" size="sm" onClick={() => setBannerForm(EMPTY_BANNER_FORM)}>
                      New
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={() => saveBannerMut.mutate(bannerForm)}
                    disabled={saveBannerMut.isPending || !selectedRouteId || !bannerForm.title?.trim()}
                  >
                    <Save className="w-4 h-4 mr-1.5" /> Save Banner
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Active &amp; Scheduled Route Banners ({banners.length})</CardTitle>
            </CardHeader>
            <CardContent className="p-0 divide-y">
              {banners.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No banners added to this route yet.
                </div>
              ) : (
                banners.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{b.placement}</Badge>
                        <Badge variant="secondary">{b.tone}</Badge>
                        {!b.is_active && <Badge variant="destructive">Hidden</Badge>}
                      </div>
                      <p className="font-semibold text-sm truncate">{b.title}</p>
                      {b.body && <p className="text-xs text-muted-foreground truncate">{b.body}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="sm" variant="ghost" onClick={() => setBannerForm(b)}>
                        Edit
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => deleteBannerMut.mutate(b.id)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: Preserved Course Catalog Sequence Drag & Drop */}
      {studioTab === 'catalog' && (
        <Card className="border-0 shadow-md bg-muted/20">
          <CardHeader className="pb-4 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-lg">Catalog Course Order</CardTitle>
              <CardDescription>Drag and drop to reorder top-level courses in the platform catalog.</CardDescription>
            </div>
            <Button onClick={handleSaveCatalogOrder} disabled={isSavingCatalog}>
              {isSavingCatalog ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Save Order
            </Button>
          </CardHeader>
          <CardContent>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleCourseDragEnd}>
              <SortableContext items={courseOrderItems.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                <div className="space-y-3">
                  {courseOrderItems.map((item) => (
                    <SortableCourseItem
                      key={item.id}
                      id={item.id}
                      title={item.title}
                      type="Course"
                      items_count={item.chapter_count || item.item_count || 0}
                      status={item.is_published ? 'published' : 'draft'}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
