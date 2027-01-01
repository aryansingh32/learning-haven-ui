import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Compass,
  Database,
  ExternalLink,
  Flag,
  FlaskConical,
  GitBranch,
  Hammer,
  Layers,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  Maximize2,
  Megaphone,
  Minus,
  Play,
  Plus,
  Rocket,
  Server,
  Shield,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import type {
  RouteBanner,
  RouteDetailResponse,
  RouteInteractiveNode,
  RouteProjectEntry,
} from '@/features/learning/api/routes.service';
import { DocsMarkdown } from './DocsMarkdown';
import { usePageCms } from '@/hooks/usePageCms';
import { cn } from '@/lib/utils';

const ICON_MAP: Record<string, typeof Server> = {
  server: Server,
  database: Database,
  zap: Zap,
  hammer: Hammer,
  shield: Shield,
  layers: Layers,
  book: BookOpen,
  code: Code2,
  terminal: Terminal,
  rocket: Rocket,
  map: MapPin,
  sparkles: Sparkles,
  git: GitBranch,
};

const BANNER_TONES: Record<RouteBanner['tone'], string> = {
  info: 'border-primary/25 bg-primary/[0.06] text-foreground',
  reward: 'border-learn/40 bg-learn/12 text-foreground',
  success: 'border-success/35 bg-success/10 text-foreground',
  warning: 'border-error/35 bg-error/10 text-foreground',
};

export type RoutePathViewMode = 'stepping' | 'list' | 'roadmap';

export function RouteBannerStrip({
  banners,
  placement,
  onTriggerBanner,
}: {
  banners: RouteBanner[];
  placement: RouteBanner['placement'];
  onTriggerBanner: (banner: RouteBanner) => void;
}) {
  const items = banners.filter((b) => b.is_active && b.placement === placement);
  if (items.length === 0) return null;

  return (
    <div className="space-y-2">
      {items.map((banner) => (
        <aside
          key={banner.id}
          className={cn(
            'flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 rounded-xl border px-3.5 py-2.5 transition-colors',
            BANNER_TONES[banner.tone] || BANNER_TONES.info
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card border border-border/70 text-primary">
              <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {banner.badge_label && (
                  <span className="rounded-full bg-card border border-primary/25 px-2 py-0.5 text-[13px] font-semibold text-primary">
                    {banner.badge_label}
                  </span>
                )}
                <p className="font-display text-sm sm:text-base font-bold text-foreground leading-snug">{banner.title}</p>
                {banner.body && (
                  <span className="text-[13px] text-muted-foreground truncate max-w-[60ch]">{banner.body}</span>
                )}
              </div>
            </div>
          </div>

          {banner.cta_label && banner.cta_action_type !== 'none' && (
            <button
              type="button"
              onClick={() => onTriggerBanner(banner)}
              className="inline-flex w-full sm:w-auto min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
            >
              {banner.cta_label}
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </aside>
      ))}
    </div>
  );
}

type WorldStation = {
  node: RouteInteractiveNode;
  x: number;
  y: number;
  index: number;
  children: Array<{
    node: RouteInteractiveNode;
    x: number;
    y: number;
    parentX: number;
    parentY: number;
  }>;
};

type CameraState = {
  x: number;
  y: number;
  scale: number;
};

type RegionLandmark = {
  unitLabel: string;
  regionNum: number;
  minX: number;
  maxX: number;
  accent: 'primary' | 'success' | 'learn';
};

function clampCamera(cam: CameraState, vw: number, vh: number, worldW: number, worldH: number): CameraState {
  const scale = Math.max(0.38, Math.min(1.85, cam.scale));
  const scaledW = worldW * scale;
  const scaledH = worldH * scale;
  const padX = Math.min(vw * 0.45, 280);
  const padY = Math.min(vh * 0.45, 220);

  let x = cam.x;
  let y = cam.y;

  if (scaledW <= vw) {
    // Allow slight wiggle around centered fit
    const center = (vw - scaledW) / 2;
    x = Math.max(center - 120, Math.min(center + 120, x));
  } else {
    x = Math.max(vw - scaledW - padX, Math.min(padX, x));
  }

  if (scaledH <= vh) {
    const centerY = (vh - scaledH) / 2;
    y = Math.max(centerY - 90, Math.min(centerY + 90, y));
  } else {
    y = Math.max(vh - scaledH - padY, Math.min(padY, y));
  }

  return { x, y, scale };
}

export function RouteSteppingPath({
  courses,
  projects = [],
  nodes: serverNodes = [],
  mapTitle,
  mapSubtitle,
  pathView: controlledView,
  onPathViewChange,
  defaultPathView = 'stepping',
  isAuthenticated,
  guestBadgeLabel,
  onOpenChapterId,
  onOpenCourseSlug,
  onOpenProject,
  onSwitchToProjectsTab,
  onUpdateNodeStatus,
  isUpdatingStatus = false,
}: {
  courses: RouteDetailResponse['courses'];
  projects?: RouteProjectEntry[];
  nodes?: RouteInteractiveNode[];
  mapTitle?: string | null;
  mapSubtitle?: string | null;
  pathView?: RoutePathViewMode;
  onPathViewChange?: (next: RoutePathViewMode) => void;
  defaultPathView?: 'stepping' | 'roadmap' | 'split';
  isAuthenticated: boolean;
  guestBadgeLabel?: string;
  onOpenChapterId: (chapterId: string, chapterNumber?: number) => void;
  onOpenCourseSlug: (slug: string) => void;
  onOpenProject: (slug: string, stageNumber?: number | null) => void;
  onSwitchToProjectsTab: () => void;
  onUpdateNodeStatus: (nodeId: string, status: 'todo' | 'in_progress' | 'completed') => void;
  isUpdatingStatus?: boolean;
}) {
  const { content: routeCms } = usePageCms('route_overview', {
    mapHeadingFallback: 'Exploration Map',
    mapHintText: 'Drag to explore · Scroll or pinch to zoom · Click any beacon',
  });
  const [internalView, setInternalView] = useState<RoutePathViewMode>(
    defaultPathView === 'roadmap' ? 'roadmap' : 'stepping'
  );
  const pathView = controlledView ?? internalView;
  const switchPathView = (next: RoutePathViewMode) => {
    if (onPathViewChange) onPathViewChange(next);
    else setInternalView(next);
  };

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isXlDesktop, setIsXlDesktop] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1280px)').matches
      : true
  );
  const [sheetDragY, setSheetDragY] = useState(0);
  const dragStartYRef = useRef<number | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [vpDims, setVpDims] = useState<{ w: number; h: number }>({ w: 1200, h: 520 });
  const [cam, setCam] = useState<CameraState>({ x: 0, y: 0, scale: 1 });
  const camRef = useRef<CameraState>(cam);
  camRef.current = cam;
  const [isDragging, setIsDragging] = useState(false);

  const userInteractedRef = useRef(false);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panOriginRef = useRef<{ ptrX: number; ptrY: number; camX: number; camY: number } | null>(null);
  const pinchOriginRef = useRef<{ dist: number; scale: number; midX: number; midY: number; camX: number; camY: number } | null>(null);
  const dragMovedRef = useRef(false);
  const camRafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1280px)');
    const sync = () => setIsXlDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    setSheetDragY(0);
    if (!selectedNodeId || isXlDesktop) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedNodeId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNodeId, isXlDesktop]);

  // Derive default interactive nodes cleanly from live courses & projects if Admin hasn't created custom nodes yet
  const effectiveNodes: RouteInteractiveNode[] = useMemo(() => {
    if (serverNodes.length > 0) return serverNodes;
    const derived: RouteInteractiveNode[] = [];
    courses.forEach((course, cIdx) => {
      course.chapters.forEach((ch, chIdx) => {
        derived.push({
          id: `auto-ch-${ch.id}`,
          route_id: course.id,
          parent_node_id: null,
          unit_label: `Unit ${cIdx + 1} · ${course.title}`,
          node_kind: 'chapter',
          title: ch.title,
          subtitle: `Chapter ${ch.chapter_number}`,
          description_md: ch.story_hook || null,
          icon_name: 'book',
          accent_tone: 'primary',
          layout_lane: 'auto',
          order_index: (cIdx + 1) * 100 + chIdx * 10,
          linked_course_id: course.id,
          linked_chapter_id: ch.id,
          linked_program_id: null,
          linked_stage_number: null,
          custom_url: null,
          click_behavior: 'inspector',
          resources_json: [],
          metadata_json: {},
          is_published: true,
          linked_course_slug: course.slug || course.id,
          linked_course_title: course.title,
          linked_chapter_number: ch.chapter_number,
          linked_chapter_title: ch.title,
          user_status:
            ch.progress?.status === 'COMPLETED'
              ? 'completed'
              : ch.progress?.status === 'IN_PROGRESS'
              ? 'in_progress'
              : 'todo',
        });
      });
    });
    if (projects[0]) {
      derived.push({
        id: `auto-proj-${projects[0].id}`,
        route_id: projects[0].id,
        parent_node_id: null,
        unit_label: 'Capstone Project & Break Rounds',
        node_kind: 'project',
        title: projects[0].title,
        subtitle: `${projects[0].stages.length} stages & break rounds`,
        description_md: projects[0].description || projects[0].short_tagline || null,
        icon_name: 'hammer',
        accent_tone: 'learn',
        layout_lane: 'center',
        order_index: 9999,
        linked_course_id: null,
        linked_chapter_id: null,
        linked_program_id: projects[0].id,
        linked_stage_number: null,
        custom_url: null,
        click_behavior: 'inspector',
        resources_json: [],
        metadata_json: {},
        is_published: true,
        linked_project_slug: projects[0].slug,
        linked_project_title: projects[0].title,
        user_status: projects[0].enrollment?.project_state === 'fixed' ? 'completed' : 'todo',
      });
    }
    return derived;
  }, [serverNodes, courses, projects]);

  const chapterMetaById = useMemo(() => {
    const map = new Map<
      string,
      {
        locked_by_plan: boolean;
        chapter_number: number;
        est_minutes?: number;
        difficulty?: string;
        completed_steps?: number;
        total_steps?: number;
      }
    >();
    for (const c of courses) {
      for (const ch of c.chapters) {
        map.set(ch.id, {
          locked_by_plan: ch.locked_by_plan,
          chapter_number: ch.chapter_number,
          est_minutes: ch.est_minutes,
          difficulty: ch.difficulty,
          completed_steps: ch.progress?.tasks_completed,
          total_steps: undefined,
        });
      }
    }
    return map;
  }, [courses]);

  const trunkNodes = useMemo(
    () => effectiveNodes.filter((n) => !n.parent_node_id && n.node_kind !== 'banner'),
    [effectiveNodes]
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string, RouteInteractiveNode[]>();
    for (const n of effectiveNodes) {
      if (!n.parent_node_id) continue;
      const list = map.get(n.parent_node_id) || [];
      list.push(n);
      map.set(n.parent_node_id, list);
    }
    return map;
  }, [effectiveNodes]);

  const firstActiveNodeId = useMemo(() => {
    const next = trunkNodes.find((n) => n.user_status !== 'completed');
    return next?.id || trunkNodes[0]?.id || null;
  }, [trunkNodes]);

  const firstActiveNode = useMemo(
    () => trunkNodes.find((n) => n.id === firstActiveNodeId) || null,
    [trunkNodes, firstActiveNodeId]
  );

  const selectedNode = useMemo(
    () => effectiveNodes.find((n) => n.id === selectedNodeId) || null,
    [effectiveNodes, selectedNodeId]
  );

  // Build spatial 2D world coordinates across the open expedition territory
  const worldData = useMemo(() => {
    const count = Math.max(1, trunkNodes.length);
    const stepX = 310;
    const marginX = 185;
    const worldW = Math.max(1260, (count - 1) * stepX + marginX * 2);
    const worldH = 520;

    const stations: WorldStation[] = trunkNodes.map((node, i) => {
      const isProject = node.node_kind === 'project';
      const x = marginX + i * stepX;
      // Graceful winding sinusoidal topography centered high enough to clear plaques + bottom radar cleanly
      const wave =
        node.layout_lane === 'left'
          ? 165
          : node.layout_lane === 'right'
          ? 295
          : node.layout_lane === 'center'
          ? 230
          : isProject
          ? 225
          : 230 + Math.sin(i * 1.65 + 0.5) * 72;

      const y = Math.round(Math.max(150, Math.min(worldH - 205, wave)));
      const rawChildren = childrenByParent.get(node.id) || [];
      const children = rawChildren.map((child, cIdx) => {
        const placeAbove = y >= 215 ? cIdx % 2 === 0 : cIdx % 2 === 1;
        const spreadX = rawChildren.length > 1 ? (cIdx - (rawChildren.length - 1) / 2) * 140 : 12;
        return {
          node: child,
          x: Math.round(x + spreadX),
          y: Math.round(placeAbove ? Math.max(66, y - 106) : Math.min(worldH - 72, y + 112)),
          parentX: x,
          parentY: y,
        };
      });

      return { node, x, y, index: i, children };
    });

    const regions: RegionLandmark[] = [];
    const byLabel = new Map<string, RegionLandmark>();
    for (const st of stations) {
      const label = st.node.unit_label?.trim() || st.node.linked_course_title || 'Learning Path';
      const existing = byLabel.get(label);
      if (existing) {
        existing.minX = Math.min(existing.minX, st.x - 120);
        existing.maxX = Math.max(existing.maxX, st.x + 120);
        if (st.node.node_kind === 'project') existing.accent = 'learn';
      } else {
        const regionNum = regions.length + 1;
        const lower = label.toLowerCase();
        const accent: RegionLandmark['accent'] =
          st.node.node_kind === 'project' || lower.includes('lab') || lower.includes('summit')
            ? 'learn'
            : lower.includes('sql') || lower.includes('postgres') || lower.includes('data')
            ? 'success'
            : 'primary';
        const reg: RegionLandmark = {
          unitLabel: label,
          regionNum,
          minX: st.x - 120,
          maxX: st.x + 120,
          accent,
        };
        byLabel.set(label, reg);
        regions.push(reg);
      }
    }

    return { worldW, worldH, stations, regions };
  }, [trunkNodes, childrenByParent]);

  const computeFitCamera = useCallback(
    (w = vpDims.w, h = vpDims.h): CameraState => {
      const safeW = Math.max(280, w);
      const safeH = Math.max(260, h);
      const fitScale = Math.max(
        0.4,
        Math.min(1.06, Math.min(safeW / worldData.worldW, safeH / worldData.worldH) * 0.94)
      );
      const x = (safeW - worldData.worldW * fitScale) / 2;
      const y = (safeH - worldData.worldH * fitScale) / 2;
      return { x, y, scale: fitScale };
    },
    [vpDims.w, vpDims.h, worldData.worldW, worldData.worldH]
  );

  const scheduleCam = useCallback(
    (next: CameraState) => {
      const clamped = clampCamera(next, vpDims.w, vpDims.h, worldData.worldW, worldData.worldH);
      if (camRafRef.current) window.cancelAnimationFrame(camRafRef.current);
      camRafRef.current = window.requestAnimationFrame(() => {
        camRafRef.current = null;
        setCam(clamped);
      });
    },
    [vpDims.w, vpDims.h, worldData.worldW, worldData.worldH]
  );

  const fitAll = useCallback(() => {
    userInteractedRef.current = false;
    setCam(computeFitCamera());
  }, [computeFitCamera]);

  const focusNodeCoords = useCallback(
    (wx: number, wy: number, targetScale?: number) => {
      userInteractedRef.current = true;
      const s = targetScale ?? Math.max(camRef.current.scale, vpDims.w < 640 ? 0.78 : 0.98);
      scheduleCam({
        x: vpDims.w / 2 - wx * s,
        y: vpDims.h / 2 - wy * s,
        scale: s,
      });
    },
    [scheduleCam, vpDims.w, vpDims.h]
  );

  const focusActiveMilestone = useCallback(() => {
    const activeStation =
      worldData.stations.find((s) => s.node.id === firstActiveNodeId) || worldData.stations[0];
    if (!activeStation) return;
    focusNodeCoords(activeStation.x, activeStation.y, vpDims.w < 640 ? 0.82 : 1.0);
    setSelectedNodeId(activeStation.node.id);
  }, [worldData.stations, firstActiveNodeId, focusNodeCoords, vpDims.w]);

  const zoomBy = useCallback(
    (factor: number, originX = vpDims.w / 2, originY = vpDims.h / 2) => {
      userInteractedRef.current = true;
      const prev = camRef.current;
      const nextScale = Math.max(0.38, Math.min(1.85, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      scheduleCam({
        scale: nextScale,
        x: originX - (originX - prev.x) * ratio,
        y: originY - (originY - prev.y) * ratio,
      });
    },
    [scheduleCam, vpDims.w, vpDims.h]
  );

  // Measure viewport dimensions + auto-fit on mount/resize unless user manually panned/zoomed
  useLayoutEffect(() => {
    if (pathView !== 'stepping') return;
    const vp = viewportRef.current;
    if (!vp) return;

    const measure = () => {
      const rect = vp.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      setVpDims({ w: rect.width, h: rect.height });
      if (!userInteractedRef.current) {
        const fitScale = Math.max(
          0.4,
          Math.min(1.06, Math.min(rect.width / worldData.worldW, rect.height / worldData.worldH) * 0.94)
        );
        setCam({
          x: (rect.width - worldData.worldW * fitScale) / 2,
          y: (rect.height - worldData.worldH * fitScale) / 2,
          scale: fitScale,
        });
      }
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(vp);
    return () => ro?.disconnect();
  }, [pathView, worldData.worldW, worldData.worldH]);

  // Non-passive wheel listener so mousewheel zooms smoothly around cursor over map without scrolling page
  useEffect(() => {
    if (pathView !== 'stepping') return;
    const vp = viewportRef.current;
    if (!vp) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoomBy(factor, cursorX, cursorY);
    };

    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [pathView, zoomBy]);

  useEffect(() => {
    return () => {
      if (camRafRef.current) window.cancelAnimationFrame(camRafRef.current);
    };
  }, []);

  const handleMapPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as Element | null;
    // Allow minimap and HUD controls to handle their own clicks cleanly
    if (target?.closest('[data-map-hud="true"]')) return;

    dragMovedRef.current = false;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      panOriginRef.current = {
        ptrX: e.clientX,
        ptrY: e.clientY,
        camX: camRef.current.x,
        camY: camRef.current.y,
      };
      pinchOriginRef.current = null;
    } else if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = viewportRef.current?.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left || 0);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top || 0);
      pinchOriginRef.current = {
        dist: Math.max(10, dist),
        scale: camRef.current.scale,
        midX,
        midY,
        camX: camRef.current.x,
        camY: camRef.current.y,
      };
      panOriginRef.current = null;
      dragMovedRef.current = true;
    }
  };

  const handleMapPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchOriginRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const p0 = pinchOriginRef.current;
      const nextScale = Math.max(0.38, Math.min(1.85, p0.scale * (dist / p0.dist)));
      const ratio = nextScale / p0.scale;
      userInteractedRef.current = true;
      setIsDragging(true);
      scheduleCam({
        scale: nextScale,
        x: p0.midX - (p0.midX - p0.camX) * ratio,
        y: p0.midY - (p0.midY - p0.camY) * ratio,
      });
      return;
    }

    if (panOriginRef.current) {
      const dx = e.clientX - panOriginRef.current.ptrX;
      const dy = e.clientY - panOriginRef.current.ptrY;
      if (Math.hypot(dx, dy) > 6) {
        dragMovedRef.current = true;
        userInteractedRef.current = true;
        setIsDragging(true);
        try {
          if (!viewportRef.current?.hasPointerCapture(e.pointerId)) {
            viewportRef.current?.setPointerCapture(e.pointerId);
          }
        } catch {
          /* ignore synthetic pointer capture rejection */
        }
        scheduleCam({
          scale: camRef.current.scale,
          x: panOriginRef.current.camX + dx,
          y: panOriginRef.current.camY + dy,
        });
      }
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    try {
      if (viewportRef.current?.hasPointerCapture(e.pointerId)) {
        viewportRef.current?.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* ignore */
    }
    if (activePointersRef.current.size < 2) pinchOriginRef.current = null;
    if (activePointersRef.current.size === 0) {
      panOriginRef.current = null;
      setIsDragging(false);
    }
  };

  const handleMapKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    // Allow normal activation on child milestone buttons
    if (target && target !== viewportRef.current && (e.key === 'Enter' || e.key === ' ')) {
      return;
    }
    const step = 90;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      userInteractedRef.current = true;
      scheduleCam({ ...camRef.current, x: camRef.current.x + step });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      userInteractedRef.current = true;
      scheduleCam({ ...camRef.current, x: camRef.current.x - step });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      userInteractedRef.current = true;
      scheduleCam({ ...camRef.current, y: camRef.current.y + step });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      userInteractedRef.current = true;
      scheduleCam({ ...camRef.current, y: camRef.current.y - step });
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomBy(1.15);
    } else if (e.key === '-') {
      e.preventDefault();
      zoomBy(0.87);
    } else if (e.key === '0') {
      e.preventDefault();
      fitAll();
    }
  };

  const performPrimaryNavigation = (node: RouteInteractiveNode) => {
    if (node.linked_chapter_id) {
      const meta = chapterMetaById.get(node.linked_chapter_id);
      onOpenChapterId(node.linked_chapter_id, meta?.chapter_number ?? node.linked_chapter_number ?? undefined);
      return;
    }
    if (node.linked_program_id && node.linked_project_slug) {
      onOpenProject(node.linked_project_slug, node.linked_stage_number);
      return;
    }
    if (node.node_kind === 'project') {
      const proj = projects.find((p) => p.id === node.linked_program_id) || projects[0];
      if (proj) onOpenProject(proj.slug, node.linked_stage_number);
      else onSwitchToProjectsTab();
      return;
    }
    if (node.linked_course_slug || node.linked_course_id) {
      onOpenCourseSlug(node.linked_course_slug || node.linked_course_id!);
      return;
    }
    if (node.custom_url) {
      if (node.custom_url.startsWith('/')) {
        window.location.assign(node.custom_url);
      } else {
        window.open(node.custom_url, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const handleNodeActivate = (node: RouteInteractiveNode) => {
    if (dragMovedRef.current) return;
    if (node.click_behavior === 'navigate') {
      performPrimaryNavigation(node);
      return;
    }
    setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
  };

  const completedTotal = effectiveNodes.filter((n) => n.node_kind !== 'banner' && n.user_status === 'completed').length;
  const totalInteractive = effectiveNodes.filter((n) => n.node_kind !== 'banner').length;
  const isPersistableNode = (n: RouteInteractiveNode) => !n.id.startsWith('auto-ch-') && !n.id.startsWith('auto-proj-');

  const inspectorBody = selectedNode && (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[13px] font-semibold text-primary capitalize">
              {selectedNode.node_kind.replace('_', ' ')}
            </span>
            {selectedNode.unit_label && (
              <span className="text-[13px] text-muted-foreground">{selectedNode.unit_label}</span>
            )}
          </div>
          <h3 className="font-display text-lg font-bold text-foreground break-words">{selectedNode.title}</h3>
          {selectedNode.subtitle && (
            <p className="text-[13px] text-muted-foreground">{selectedNode.subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSelectedNodeId(null)}
          aria-label="Close topic details"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {isPersistableNode(selectedNode) && (
        <div className="space-y-2 border-y border-border py-3.5">
          <p className="text-[13px] font-semibold text-muted-foreground">Your progress status</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'todo', label: 'To do' },
                { id: 'in_progress', label: 'In progress' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((opt) => {
              const active = (selectedNode.user_status || 'todo') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isAuthenticated || isUpdatingStatus}
                  onClick={() => onUpdateNodeStatus(selectedNode.id, opt.id)}
                  className={cn(
                    'min-h-11 rounded-full border px-3.5 text-[13px] font-semibold transition-colors disabled:opacity-60',
                    active
                      ? opt.id === 'completed'
                        ? 'border-success bg-success/15 text-success-text'
                        : 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {!isAuthenticated && (
            <p className="text-[13px] text-muted-foreground">Sign in to save personal topic progress checkpoints.</p>
          )}
        </div>
      )}

      {selectedNode.description_md && (
        <div className="prose-sm min-w-0">
          <DocsMarkdown content={selectedNode.description_md} />
        </div>
      )}

      <div className="space-y-2.5 pt-1">
        {selectedNode.linked_chapter_id && (
          <button
            type="button"
            onClick={() =>
              onOpenChapterId(
                selectedNode.linked_chapter_id!,
                selectedNode.linked_chapter_number ?? chapterMetaById.get(selectedNode.linked_chapter_id!)?.chapter_number
              )
            }
            className="w-full min-h-11 inline-flex items-center justify-between gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
          >
            <span className="min-w-0 truncate text-left">
              {selectedNode.linked_chapter_number
                ? `Open Chapter ${selectedNode.linked_chapter_number}: ${selectedNode.linked_chapter_title || selectedNode.title}`
                : 'Open linked chapter'}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        )}

        {selectedNode.linked_course_slug && (
          <button
            type="button"
            onClick={() => onOpenCourseSlug(selectedNode.linked_course_slug!)}
            className="w-full min-h-11 inline-flex items-center justify-between gap-2 rounded-full border border-border bg-background px-4 text-sm font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
          >
            <span className="min-w-0 truncate text-left">
              Course syllabus: {selectedNode.linked_course_title || 'Open course'}
            </span>
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        )}

        {(selectedNode.linked_project_slug || selectedNode.node_kind === 'project') && (
          <button
            type="button"
            onClick={() => {
              const slug = selectedNode.linked_project_slug || projects[0]?.slug;
              if (slug) onOpenProject(slug, selectedNode.linked_stage_number);
              else onSwitchToProjectsTab();
            }}
            className="w-full min-h-11 inline-flex items-center justify-between gap-2 rounded-full border border-learn/60 bg-learn/15 px-4 text-sm font-semibold text-reward-text hover:bg-learn/25 transition-colors"
          >
            <span className="min-w-0 truncate text-left">
              {selectedNode.linked_stage_number
                ? `Launch Project Stage ${selectedNode.linked_stage_number}: ${selectedNode.linked_project_title || ''}`
                : `Launch ${selectedNode.linked_project_title || projects[0]?.title || 'Project IDE'}`}
            </span>
            <Hammer className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        )}

        {selectedNode.custom_url && (
          <a
            href={selectedNode.custom_url}
            target={selectedNode.custom_url.startsWith('/') ? undefined : '_blank'}
            rel={selectedNode.custom_url.startsWith('/') ? undefined : 'noopener noreferrer'}
            className="w-full min-h-11 inline-flex items-center justify-between gap-2 rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
          >
            <span className="min-w-0 truncate">Open linked resource</span>
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>

      {Array.isArray(selectedNode.resources_json) && selectedNode.resources_json.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3.5">
          <p className="text-[13px] font-semibold text-foreground">Recommended readings &amp; links</p>
          <ul className="space-y-1">
            {selectedNode.resources_json.map((res, idx) => (
              <li key={idx}>
                {res.url?.startsWith('/') ? (
                  <Link
                    to={res.url}
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4"
                  >
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{res.label}</span>
                  </Link>
                ) : (
                  <a
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline underline-offset-4"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{res.label}</span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  const inspectorPanel = selectedNode && (
    isXlDesktop ? (
      <aside
        data-testid="route-node-inspector"
        className="forge-inspector-panel rounded-2xl border border-border bg-card p-5 space-y-5 xl:sticky forge-sticky-rail min-w-0 shadow-sm"
      >
        {inspectorBody}
      </aside>
    ) : typeof document !== 'undefined' ? (
      createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center xl:hidden">
          <button
            type="button"
            aria-label="Close topic drawer"
            onClick={() => setSelectedNodeId(null)}
            className="fixed inset-0 bg-foreground/35 backdrop-blur-[2px]"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={selectedNode.title}
            data-testid="route-node-inspector"
            style={{ transform: sheetDragY > 0 ? `translateY(${sheetDragY}px)` : undefined }}
            className="forge-mobile-sheet relative z-10 w-full max-h-[84dvh] flex flex-col rounded-t-3xl border-t border-border bg-card shadow-2xl pb-[env(safe-area-inset-bottom,0px)]"
          >
            <div
              onPointerDown={(e) => {
                dragStartYRef.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (dragStartYRef.current === null) return;
                const delta = Math.max(0, e.clientY - dragStartYRef.current);
                setSheetDragY(delta);
              }}
              onPointerUp={() => {
                if (sheetDragY > 88) setSelectedNodeId(null);
                dragStartYRef.current = null;
                setSheetDragY(0);
              }}
              onPointerCancel={() => {
                dragStartYRef.current = null;
                setSheetDragY(0);
              }}
              className="flex shrink-0 cursor-grab items-center justify-center py-3 touch-none select-none"
            >
              <span aria-hidden="true" className="h-1.5 w-12 rounded-full bg-border" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 space-y-5">
              {inspectorBody}
            </div>
          </aside>
        </div>,
        document.body
      )
    ) : null
  );

  // TRUE INTERACTIVE PANNABLE & ZOOMABLE 2D EXPEDITION WORLD MAP
  const renderInteractiveWorldMap = () => {
    const { worldW, worldH, stations, regions } = worldData;

    // Build smooth highway cubic Bezier path strings linking trunk beacons
    const segments = stations.slice(0, -1).map((fromSt, idx) => {
      const toSt = stations[idx + 1];
      const dx = toSt.x - fromSt.x;
      const c1x = fromSt.x + dx * 0.52;
      const c1y = fromSt.y;
      const c2x = toSt.x - dx * 0.52;
      const c2y = toSt.y;
      return {
        key: `${fromSt.node.id}-${toSt.node.id}`,
        d: `M ${fromSt.x} ${fromSt.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${toSt.x} ${toSt.y}`,
        completed: fromSt.node.user_status === 'completed',
        toProject: toSt.node.node_kind === 'project',
        active: fromSt.node.id === firstActiveNodeId,
      };
    });

    const zoomPct = Math.round(cam.scale * 100);
    const minimapW = 148;
    const minimapH = 68;
    const rectX = Math.max(0, Math.min(minimapW, (-cam.x / cam.scale / worldW) * minimapW));
    const rectY = Math.max(0, Math.min(minimapH, (-cam.y / cam.scale / worldH) * minimapH));
    const rectW = Math.min(minimapW, Math.max(14, (vpDims.w / cam.scale / worldW) * minimapW));
    const rectH = Math.min(minimapH, Math.max(12, (vpDims.h / cam.scale / worldH) * minimapH));

    return (
      <div
        ref={viewportRef}
        data-testid="route-world-map"
        tabIndex={0}
        role="application"
        aria-roledescription="interactive map"
        aria-label="Interactive route world map. Drag to pan, scroll or press plus and minus to zoom, or press Tab to move across milestones."
        onPointerDown={handleMapPointerDown}
        onPointerMove={handleMapPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onKeyDown={handleMapKeyDown}
        onClickCapture={(e) => {
          if (dragMovedRef.current) {
            e.preventDefault();
            e.stopPropagation();
            dragMovedRef.current = false;
          }
        }}
        style={{ touchAction: 'none' }}
        className={cn(
          'relative h-[min(430px,49dvh)] min-h-[350px] w-full overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-b from-[#F8FAFF] via-[#F2F6FE] to-[#E8F0FE] dark:from-[#0E131F] dark:via-[#11192B] dark:to-[#0C1220] select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        )}
      >
        {/* Subtle Cartographic Coordinate Dots Grid locked subtly to camera */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45 dark:opacity-25"
          style={{
            backgroundImage: 'radial-gradient(hsl(var(--primary) / 0.28) 1px, transparent 1px)',
            backgroundSize: `${Math.max(16, Math.round(28 * cam.scale))}px ${Math.max(16, Math.round(28 * cam.scale))}px`,
            backgroundPosition: `${Math.round(cam.x)}px ${Math.round(cam.y)}px`,
          }}
        />

        {/* Transformed 2D World Space Layer */}
        <div
          style={{
            width: worldW,
            height: worldH,
            transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.scale})`,
            transformOrigin: '0 0',
          }}
          className="relative will-change-transform"
        >
          {/* Geographic World Horizons & Contour Lines */}
          <svg
            width={worldW}
            height={worldH}
            viewBox={`0 0 ${worldW} ${worldH}`}
            className="pointer-events-none absolute inset-0 overflow-visible"
            aria-hidden="true"
          >
            {/* Layered low-contrast elevation silhouettes behind territories */}
            <path
              d={`M 0 ${worldH} L 0 ${worldH - 135} C ${worldW * 0.16} ${worldH - 220}, ${worldW * 0.34} ${worldH - 110}, ${worldW * 0.52} ${worldH - 195} C ${worldW * 0.72} ${worldH - 275}, ${worldW * 0.88} ${worldH - 140}, ${worldW} ${worldH - 210} L ${worldW} ${worldH} Z`}
              fill="hsl(var(--primary) / 0.055)"
            />
            <path
              d={`M 0 ${worldH} L 0 ${worldH - 85} C ${worldW * 0.22} ${worldH - 145}, ${worldW * 0.45} ${worldH - 65}, ${worldW * 0.7} ${worldH - 135} C ${worldW * 0.88} ${worldH - 180}, ${worldW * 0.96} ${worldH - 95}, ${worldW} ${worldH - 115} L ${worldW} ${worldH} Z`}
              fill="hsl(var(--primary) / 0.065)"
            />
            {/* Topographic contour lines */}
            <path
              d={`M -40 130 C ${worldW * 0.25} 70, ${worldW * 0.55} 180, ${worldW + 40} 105`}
              fill="none"
              stroke="hsl(var(--primary) / 0.12)"
              strokeWidth="1.5"
              strokeDasharray="6 8"
            />
            <path
              d={`M -40 435 C ${worldW * 0.3} 495, ${worldW * 0.72} 375, ${worldW + 40} 445`}
              fill="none"
              stroke="hsl(var(--primary) / 0.1)"
              strokeWidth="1.5"
              strokeDasharray="4 10"
            />

            {/* Connecting Dashed Spur Tracks from Parent Trunk Stations to Child Roadmap Satellites */}
            {stations.flatMap((st) =>
              st.children.map((ch) => {
                const midY = (ch.parentY + ch.y) / 2;
                const spurD = `M ${ch.parentX} ${ch.parentY} C ${ch.parentX} ${midY}, ${ch.x} ${midY}, ${ch.x} ${ch.y}`;
                return (
                  <path
                    key={`spur-${ch.node.id}`}
                    d={spurD}
                    fill="none"
                    stroke={ch.node.user_status === 'completed' ? 'hsl(var(--success) / 0.65)' : 'hsl(var(--primary) / 0.42)'}
                    strokeWidth="2.5"
                    strokeDasharray="6 5"
                    strokeLinecap="round"
                  />
                );
              })
            )}

            {/* Main Glowing Highway Curves Connecting Trunk Beacons */}
            <defs>
              {segments.map((seg, i) => (
                <linearGradient key={`hg-${seg.key}`} id={`world-road-${i}`} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop
                    offset="0%"
                    stopColor={seg.completed ? '#1F7A55' : seg.active ? '#2F6CE5' : '#96B0DF'}
                  />
                  <stop
                    offset="100%"
                    stopColor={seg.toProject ? '#E5B242' : seg.completed ? '#1F7A55' : '#7BA0DF'}
                  />
                </linearGradient>
              ))}
            </defs>

            {segments.map((seg, i) => (
              <g key={seg.key}>
                <path
                  d={seg.d}
                  fill="none"
                  stroke={seg.toProject ? 'hsl(var(--learn) / 0.2)' : 'hsl(var(--primary) / 0.16)'}
                  strokeWidth="16"
                  strokeLinecap="round"
                />
                <path
                  d={seg.d}
                  fill="none"
                  stroke={`url(#world-road-${i})`}
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity={seg.completed || seg.active || seg.toProject ? 0.96 : 0.72}
                />
                {(seg.completed || seg.active) && (
                  <path
                    d={seg.d}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                    strokeLinecap="round"
                    opacity="0.55"
                    className="forge-path-stream"
                  />
                )}
              </g>
            ))}
          </svg>

          {/* Subtle Regional Territory Markers (plain cartographic typography pinned cleanly high in the terrain) */}
          {regions.map((reg) => (
            <div
              key={reg.unitLabel}
              aria-hidden="true"
              style={{ left: Math.max(24, reg.minX + 18), top: 20 }}
              className="pointer-events-none absolute flex items-center gap-2"
            >
              <span
                className={cn(
                  'h-2 w-2 rounded-full shrink-0',
                  reg.accent === 'learn'
                    ? 'bg-learn'
                    : reg.accent === 'success'
                    ? 'bg-success'
                    : 'bg-primary'
                )}
              />
              <span className="font-display text-[13px] font-semibold tracking-tight text-muted-foreground/85 whitespace-nowrap">
                {reg.unitLabel}
              </span>
            </div>
          ))}

          {/* Interactive Child Topic Waypoints (roadmap_topic satellites orbiting trunk beacons) */}
          {stations.flatMap((st) =>
            st.children.map((ch) => {
              const cSelected = selectedNodeId === ch.node.id;
              const cDone = ch.node.user_status === 'completed';
              return (
                <div
                  key={ch.node.id}
                  style={{ left: ch.x, top: ch.y, transform: 'translate(-50%, -50%)' }}
                  className="absolute z-20"
                >
                  <button
                    type="button"
                    onClick={() => handleNodeActivate(ch.node)}
                    onFocus={() => focusNodeCoords(ch.x, ch.y)}
                    aria-pressed={cSelected}
                    className={cn(
                      'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold whitespace-nowrap shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:-translate-y-0.5',
                      cSelected
                        ? 'border-primary bg-primary text-primary-foreground shadow-md'
                        : cDone
                        ? 'border-success/60 bg-card text-success-text'
                        : 'border-border/90 bg-card/95 text-foreground hover:border-primary'
                    )}
                  >
                    <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{ch.node.title}</span>
                  </button>
                </div>
              );
            })
          )}

          {/* Trunk Map Monuments + Floating Station Plaques */}
          {stations.map(({ node, x, y, index }) => {
            const isProject = node.node_kind === 'project';
            const done = node.user_status === 'completed';
            const isCurrent = node.id === firstActiveNodeId;
            const selected = selectedNodeId === node.id;
            const chMeta = node.linked_chapter_id ? chapterMetaById.get(node.linked_chapter_id) : undefined;
            const isLocked = Boolean(
              chMeta?.locked_by_plan || (!isAuthenticated && chMeta && chMeta.chapter_number > 1)
            );
            const Icon = ICON_MAP[node.icon_name] || (isProject ? FlaskConical : Server);
            const estHours = chMeta?.est_minutes ? `~${Math.max(1, Math.round((chMeta.est_minutes / 60) * 4) || 1)}h` : null;

            return (
              <div
                key={node.id}
                style={{ left: x, top: y, transform: 'translate(-50%, -50%)' }}
                className="absolute z-30 flex flex-col items-center"
              >
                {/* Floating Pennant above current frontier milestone */}
                {isCurrent && (
                  <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-0.5 text-[13px] font-bold text-primary-foreground shadow-md whitespace-nowrap">
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
                    {!isAuthenticated && chMeta?.chapter_number === 1
                      ? guestBadgeLabel || 'Free preview'
                      : 'Start Here'}
                  </span>
                )}

                {/* Tactile 3D Monument Beacon */}
                <button
                  type="button"
                  data-map-anchor={index}
                  onClick={() => handleNodeActivate(node)}
                  onFocus={() => focusNodeCoords(x, y)}
                  aria-pressed={selected}
                  aria-label={`${node.title} (${isProject ? 'Project Lab' : `Step ${index + 1}`})`}
                  className={cn(
                    'relative flex items-center justify-center border-2 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-[3px] active:shadow-none',
                    isProject
                      ? 'h-[74px] w-[74px] rounded-2xl border-learn bg-gradient-to-br from-[#FFEBA8] via-[#FAD66B] to-[#EEB535] text-[#171A35] shadow-[0_6px_0_0_hsl(var(--learn)/0.45)]'
                      : done
                      ? 'h-16 w-16 rounded-full border-success bg-success text-white shadow-[0_6px_0_0_hsl(var(--success)/0.42)]'
                      : isCurrent
                      ? 'h-[68px] w-[68px] rounded-full border-primary bg-primary text-primary-foreground shadow-[0_6px_0_0_hsl(var(--primary)/0.45)] ring-4 ring-primary/20'
                      : isLocked
                      ? 'h-16 w-16 rounded-full border-border bg-secondary text-muted-foreground shadow-[0_5px_0_0_hsl(var(--border))]'
                      : 'h-16 w-16 rounded-full border-primary/55 bg-card text-primary shadow-[0_5px_0_0_hsl(var(--primary)/0.25)] hover:border-primary',
                    selected && 'ring-4 ring-primary/40 scale-105'
                  )}
                >
                  {done ? (
                    <Check className="h-7 w-7 stroke-[2.75]" aria-hidden="true" />
                  ) : isProject ? (
                    <FlaskConical className="h-7 w-7" aria-hidden="true" />
                  ) : isLocked ? (
                    <Lock className="h-5 w-5" aria-hidden="true" />
                  ) : isCurrent ? (
                    <Play className="h-7 w-7 fill-current ml-0.5" aria-hidden="true" />
                  ) : (
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  )}

                  {/* Step counter badge */}
                  <span
                    className={cn(
                      'absolute -right-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 font-display text-[13px] font-bold tabular-nums shadow-sm',
                      isProject
                        ? 'border-learn bg-ink text-ink-foreground'
                        : 'border-border bg-card text-foreground'
                    )}
                  >
                    {isProject ? <Flag className="h-3 w-3" aria-hidden="true" /> : index + 1}
                  </span>
                </button>

                {/* Crisp Map Waypoint Plaque below Beacon */}
                <button
                  type="button"
                  onClick={() => handleNodeActivate(node)}
                  className={cn(
                    'mt-2.5 min-h-11 rounded-xl border px-3.5 py-2 text-center shadow-sm transition-colors max-w-[232px]',
                    isProject
                      ? 'border-learn/70 bg-[#FFF9E6] dark:bg-card text-foreground hover:border-learn'
                      : selected
                      ? 'border-primary bg-card text-foreground ring-2 ring-primary/20'
                      : 'border-border/85 bg-card/95 text-foreground hover:border-primary'
                  )}
                >
                  <p className="font-display text-sm font-bold leading-snug">{node.title}</p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">
                    {node.subtitle || (isProject ? 'Sandbox Lab' : `Chapter ${index + 1}`)}
                    {estHours ? ` · ${estHours}` : ''}
                  </p>
                </button>
              </div>
            );
          })}
        </div>

        {/* Interactive Minimap Radar (bottom-left) */}
        <div
          data-map-hud="true"
          aria-hidden="true"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const relX = (e.clientX - box.left) / box.width;
            const relY = (e.clientY - box.top) / box.height;
            focusNodeCoords(relX * worldW, relY * worldH, camRef.current.scale);
          }}
          title="Click radar to jump camera"
          className="hidden sm:block absolute bottom-3 left-3 z-30 h-[68px] w-[148px] rounded-xl border border-border/90 bg-card/90 p-1 shadow-md backdrop-blur-md cursor-crosshair overflow-hidden"
        >
          <svg width="100%" height="100%" viewBox={`0 0 ${worldW} ${worldH}`} preserveAspectRatio="none">
            {segments.map((seg) => (
              <path
                key={`mm-${seg.key}`}
                d={seg.d}
                fill="none"
                stroke="hsl(var(--primary) / 0.45)"
                strokeWidth="16"
                strokeLinecap="round"
              />
            ))}
            {stations.map((st) => (
              <circle
                key={`mm-pt-${st.node.id}`}
                cx={st.x}
                cy={st.y}
                r="26"
                fill={
                  st.node.node_kind === 'project'
                    ? '#E5B242'
                    : st.node.user_status === 'completed'
                    ? '#1F7A55'
                    : st.node.id === firstActiveNodeId
                    ? '#2F6CE5'
                    : '#94A3B8'
                }
              />
            ))}
          </svg>
          <div
            style={{
              left: rectX,
              top: rectY,
              width: rectW,
              height: rectH,
            }}
            className="pointer-events-none absolute rounded border border-primary bg-primary/15"
          />
        </div>

        {/* Floating Zoom & Pan HUD Controls (bottom-right) */}
        <div
          data-map-hud="true"
          role="group"
          aria-label="Map camera controls"
          className="absolute bottom-3 right-3 z-30 flex items-center gap-1 rounded-full border border-border/90 bg-card/95 p-1 shadow-md backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => zoomBy(0.84)}
            title="Zoom out (-)"
            aria-label="Zoom out"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="hidden md:inline px-1.5 text-[13px] font-semibold text-muted-foreground tabular-nums">
            {zoomPct}%
          </span>
          <button
            type="button"
            onClick={() => zoomBy(1.18)}
            title="Zoom in (+)"
            aria-label="Zoom in"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="h-5 w-px bg-border" aria-hidden="true" />
          <button
            type="button"
            onClick={fitAll}
            title="Fit whole map (0)"
            aria-label="Fit entire map"
            className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Fit</span>
          </button>
          {firstActiveNode && (
            <button
              type="button"
              onClick={focusActiveMilestone}
              title={`Focus active milestone: ${firstActiveNode.title}`}
              aria-label="Center active milestone"
              className="inline-flex h-11 items-center gap-1.5 rounded-full bg-primary/12 px-3 text-[13px] font-semibold text-primary hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Active</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  // COMPACT LIST VIEW (zero nested boxy clutter; clean connected timeline)
  const renderListView = () => {
    const safeActiveIdx = trunkNodes.findIndex((n) => n.user_status !== 'completed');
    const activeIdx = safeActiveIdx === -1 ? trunkNodes.length : safeActiveIdx;

    return (
      <div className="relative pt-2 divide-y divide-border/80 rounded-2xl border border-border bg-card overflow-hidden">
        {trunkNodes.map((node, idx) => {
          const isProject = node.node_kind === 'project';
          const done = node.user_status === 'completed';
          const isActive = idx === activeIdx && !done;
          const chMeta = node.linked_chapter_id ? chapterMetaById.get(node.linked_chapter_id) : undefined;
          const locked = Boolean(
            chMeta?.locked_by_plan || (!isAuthenticated && chMeta && chMeta.chapter_number > 1)
          );
          const childBranches = childrenByParent.get(node.id) || [];

          return (
            <div
              key={node.id}
              className={cn(
                'flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-4 transition-colors',
                isActive && 'bg-primary/[0.05]'
              )}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-muted-foreground tabular-nums">
                    {isProject ? 'Project Lab' : `Step ${idx + 1}`}
                  </span>
                  {done && (
                    <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-[13px] font-semibold text-success-text">
                      Completed
                    </span>
                  )}
                  {isActive && (
                    <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[13px] font-semibold text-primary">
                      Active
                    </span>
                  )}
                  {locked && !done && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-[13px] font-semibold text-muted-foreground">
                      <Lock className="h-3 w-3" aria-hidden="true" /> Sign in
                    </span>
                  )}
                </div>
                <h3 className="font-display text-base sm:text-lg font-bold text-foreground">{node.title}</h3>
                {node.description_md && (
                  <p className="text-sm text-muted-foreground max-w-[65ch] line-clamp-1">
                    {node.description_md.replace(/[#`*]/g, '')}
                  </p>
                )}

                {childBranches.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1.5">
                    {childBranches.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => handleNodeActivate(child)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
                      >
                        <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{child.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNodeActivate(node)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-sm font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => performPrimaryNavigation(node)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
                >
                  {isProject ? 'Launch Lab' : done ? 'Revisit' : 'Start'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // ROADMAP.SH TREE GRAPH
  const renderRoadmapTree = () => (
    <div className="min-w-0 w-full rounded-2xl border border-border bg-card/70 p-4 sm:p-6 space-y-5" aria-label="Interactive roadmap tree">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-bold text-foreground">Interactive Topic Map</h3>
          <p className="text-sm text-muted-foreground">
            Click any milestone or skill branch to view study notes, track completion, or jump directly to practice.
          </p>
        </div>
        <span className="shrink-0 text-[13px] font-semibold text-muted-foreground tabular-nums">
          {completedTotal}/{totalInteractive} completed
        </span>
      </div>

      <div className="relative space-y-5">
        {trunkNodes.map((trunk, idx) => {
          const children = childrenByParent.get(trunk.id) || [];
          const Icon = ICON_MAP[trunk.icon_name] || Sparkles;
          const done = trunk.user_status === 'completed';
          const selected = selectedNodeId === trunk.id;

          return (
            <div key={trunk.id} className="relative flex flex-col items-center">
              {idx > 0 && (
                <svg width="24" height="24" viewBox="0 0 24 24" className="text-primary/60 shrink-0" aria-hidden="true">
                  <line
                    x1="12"
                    y1="0"
                    x2="12"
                    y2="24"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    className={done ? 'forge-path-stream' : undefined}
                  />
                </svg>
              )}

              <div className="w-full grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center">
                <div className="hidden md:flex flex-col items-end gap-2">
                  {idx % 2 === 1 &&
                    children.map((child) => (
                      <div key={child.id} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleNodeActivate(child)}
                          className={cn(
                            'min-h-11 rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition-colors hover:border-primary',
                            selectedNodeId === child.id
                              ? 'border-primary bg-primary/10 text-primary'
                              : child.user_status === 'completed'
                              ? 'border-success/40 bg-success/10 text-success-text'
                              : 'border-border bg-card text-foreground'
                          )}
                        >
                          <span className="flex items-center gap-1.5">
                            {child.user_status === 'completed' && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" aria-hidden="true" />
                            )}
                            {child.title}
                          </span>
                        </button>
                        <span className="h-0.5 w-6 border-t-2 border-dashed border-border" aria-hidden="true" />
                      </div>
                    ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleNodeActivate(trunk)}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-colors w-full max-w-sm min-w-0 mx-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'border-primary bg-primary/10'
                      : done
                      ? 'border-success/60 bg-success/10'
                      : trunk.node_kind === 'project'
                      ? 'border-learn bg-learn/15'
                      : 'border-border bg-card hover:border-primary/70'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                      done
                        ? 'bg-success text-white'
                        : trunk.node_kind === 'project'
                        ? 'bg-learn text-[#171A35]'
                        : 'bg-primary/15 text-primary'
                    )}
                  >
                    {done ? <Check className="h-4 w-4" aria-hidden="true" /> : <Icon className="h-4 w-4" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    {trunk.unit_label && (
                      <p className="text-[13px] font-medium text-muted-foreground truncate">{trunk.unit_label}</p>
                    )}
                    <p className="font-display text-sm sm:text-base font-bold text-foreground truncate">{trunk.title}</p>
                  </div>
                </button>

                <div className="hidden md:flex flex-col items-start gap-2">
                  {idx % 2 === 0 &&
                    children.map((child) => (
                      <div key={child.id} className="flex items-center gap-2">
                        <span className="h-0.5 w-6 border-t-2 border-dashed border-border" aria-hidden="true" />
                        <button
                          type="button"
                          onClick={() => handleNodeActivate(child)}
                          className={cn(
                            'min-h-11 rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition-colors hover:border-primary',
                            selectedNodeId === child.id
                              ? 'border-primary bg-primary/10 text-primary'
                              : child.user_status === 'completed'
                              ? 'border-success/40 bg-success/10 text-success-text'
                              : 'border-border bg-card text-foreground'
                          )}
                        >
                          <span className="flex items-center gap-1.5">
                            {child.user_status === 'completed' && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" aria-hidden="true" />
                            )}
                            {child.title}
                          </span>
                        </button>
                      </div>
                    ))}
                </div>
              </div>

              {children.length > 0 && (
                <div className="md:hidden mt-2 flex flex-wrap justify-center gap-2 max-w-full">
                  {children.map((child) => (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => handleNodeActivate(child)}
                      className={cn(
                        'min-h-11 rounded-xl border px-3.5 py-2 text-[13px] font-semibold max-w-full',
                        selectedNodeId === child.id
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-card text-foreground'
                      )}
                    >
                      {child.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        'min-w-0 grid gap-5 items-start',
        isXlDesktop && selectedNode ? 'xl:grid-cols-[minmax(0,1fr)_380px]' : 'grid-cols-[minmax(0,1fr)]'
      )}
    >
      <div className="min-w-0 space-y-2">
        {/* Minimal View Header: Map Caption + Mode Switcher (zero nested boxes, zero search/filter bars) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-foreground">
              {mapTitle || routeCms.mapHeadingFallback}
            </h2>
            <p className="text-[13px] text-muted-foreground">
              {pathView === 'stepping'
                ? routeCms.mapHintText
                : mapSubtitle || 'Interactive curriculum milestones'}
            </p>
          </div>

          <div
            role="group"
            aria-label="Path view layout"
            className="flex forge-tab-scroller items-center max-w-full rounded-full border border-border bg-card p-1"
          >
            {(
              [
                { id: 'stepping', label: 'Map View', Icon: LayoutGrid },
                { id: 'list', label: 'List View', Icon: List },
                { id: 'roadmap', label: 'Roadmap tree', Icon: GitBranch },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={pathView === id}
                onClick={() => switchPathView(id)}
                className={cn(
                  'inline-flex min-h-11 items-center gap-1 sm:gap-1.5 rounded-full px-2.5 sm:px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors',
                  pathView === id
                    ? 'bg-ink text-ink-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {pathView === 'stepping' && renderInteractiveWorldMap()}
        {pathView === 'list' && renderListView()}
        {pathView === 'roadmap' && renderRoadmapTree()}
      </div>

      {inspectorPanel}
    </div>
  );
}
