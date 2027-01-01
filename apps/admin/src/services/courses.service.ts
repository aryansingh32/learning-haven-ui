import api from './api';

export interface Course {
    id: string;
    title: string;
    description?: string;
    cover_image?: string;
    difficulty_level?: string;
    duration_days?: number;
    is_premium?: boolean;
    is_published?: boolean;
    is_active: boolean;
    created_at: string;
    price?: number | null;
    currency?: string;
    is_individually_purchasable?: boolean;
    route_id?: string | null;
    track_order?: number | null;
    items?: CourseItem[];
}

export interface AdminRouteProjectLink {
    program_id: string;
    order_index: number;
    is_primary: boolean;
    recommended_after_course_order?: number | null;
    custom_summary?: string | null;
    slug?: string;
    title?: string;
}

export interface AdminLearningRoute {
    id: string;
    slug: string;
    title: string;
    tagline?: string | null;
    description?: string | null;
    status: 'active' | 'coming_soon' | 'archived';
    sort_order: number;
    default_project_id?: string | null;
    project_slug?: string | null;
    project_title?: string | null;
    estimated_hours?: number | null;
    badge_label?: string | null;
    overview_heading?: string | null;
    overview_summary?: string | null;
    projects_heading?: string | null;
    projects_summary?: string | null;
    primary_cta_label?: string | null;
    continue_cta_label?: string | null;
    projects_cta_label?: string | null;
    safety_disclaimer?: string | null;
    ui_config?: {
        auto_expand_challenge?: boolean;
        default_route_tab?: 'curriculum' | 'projects';
        default_path_view?: 'stepping' | 'roadmap' | 'split';
        show_contract_tab?: boolean;
        show_step_orbs?: boolean;
        guest_badge_label?: string;
        pipeline_labels?: Array<{ id: string; label: string }>;
    };
    projects?: AdminRouteProjectLink[];
}

export interface AdminRouteNode {
    id: string;
    route_id: string;
    parent_node_id?: string | null;
    unit_label?: string | null;
    node_kind: 'chapter' | 'course' | 'project' | 'roadmap_topic' | 'banner' | 'custom';
    title: string;
    subtitle?: string | null;
    description_md?: string | null;
    icon_name: string;
    accent_tone: string;
    layout_lane: 'auto' | 'left' | 'center' | 'right';
    order_index: number;
    linked_course_id?: string | null;
    linked_chapter_id?: string | null;
    linked_program_id?: string | null;
    linked_stage_number?: number | null;
    custom_url?: string | null;
    click_behavior: 'inspector' | 'navigate';
    resources_json?: Array<{ label: string; url: string; kind?: string }>;
    is_published: boolean;
    linked_course_title?: string | null;
    linked_chapter_title?: string | null;
    linked_project_title?: string | null;
}

export interface AdminRouteBanner {
    id: string;
    route_id: string;
    title: string;
    body?: string | null;
    badge_label?: string | null;
    tone: 'info' | 'reward' | 'success' | 'warning';
    placement: 'top' | 'between_sections' | 'before_projects';
    cta_label?: string | null;
    cta_action_type: 'none' | 'course' | 'chapter' | 'project' | 'roadmap_node' | 'tab_projects' | 'url';
    cta_target?: string | null;
    order_index: number;
    is_active: boolean;
}

export interface AdminSpellbookCard {
    id: string;
    slug: string;
    title: string;
    topic_tag: string;
    route_slug: string;
    chapter_id?: string | null;
    stage_id?: string | null;
    summary_md: string;
    code_snippet?: string | null;
    sort_order: number;
}

export interface CourseItem {
    id: string;
    course_id: string;
    problem_id: string;
    order_index: number;
    problem?: any;
}

export interface CourseLearningSettings {
    course_id: string;
    /** Chapter N opens (N-1) × this many days after the learner starts. null = no drip. */
    drip_interval_days: number | null;
    prerequisites: { course_id: string; title: string; slug: string }[];
}

export type CourseExportType = 'chapters_meta' | 'chapter_steps';

export const coursesService = {
    list: async () => {
        const res = await api.get<Course[]>('/admin/courses');
        return res.data;
    },
    create: async (data: Partial<Course>) => {
        const res = await api.post<Course>('/admin/courses', data);
        return res.data;
    },
    update: async (id: string, data: Partial<Course>) => {
        const res = await api.put<Course>(`/admin/courses/${id}`, data);
        return res.data;
    },
    delete: async (id: string) => {
        await api.delete(`/admin/courses/${id}`);
    },
    bulkDelete: async (ids: string[]) => {
        const res = await api.post('/admin/courses/bulk-delete', { ids });
        return res.data;
    },
    addItem: async (id: string, data: { problem_id: string; order_index?: number }) => {
        const res = await api.post(`/admin/courses/${id}/items`, data);
        return res.data;
    },
    removeItem: async (id: string, itemId: string) => {
        await api.delete(`/admin/courses/${id}/items/${itemId}`);
    },
    reorderItems: async (id: string, items: { id: string; order_index: number }[]) => {
        const res = await api.put(`/admin/courses/${id}/reorder`, { items });
        return res.data;
    },
    getLearningSettings: async (id: string) => {
        const res = await api.get<CourseLearningSettings>(`/admin/courses/${id}/learning-settings`);
        return res.data;
    },
    saveLearningSettings: async (id: string, data: { drip_interval_days: number | null; prerequisite_ids: string[] }) => {
        const res = await api.put<CourseLearningSettings>(`/admin/courses/${id}/learning-settings`, data);
        return res.data;
    },
    /** CSV in the content-import format, so a course can be edited in a spreadsheet and imported back. */
    exportCourse: async (id: string, type: CourseExportType) => {
        const res = await api.get<Blob>(`/admin/courses/${id}/export`, { params: { type }, responseType: 'blob' });
        return res.data;
    },
    listRoutes: async () => {
        const res = await api.get<{ routes: AdminLearningRoute[] }>('/admin/routes');
        return res.data.routes;
    },
    createRoute: async (payload: Partial<AdminLearningRoute>) => {
        const res = await api.post<{ route: AdminLearningRoute }>('/admin/routes', payload);
        return res.data.route;
    },
    updateRoute: async (id: string, payload: Partial<AdminLearningRoute>) => {
        const res = await api.put<{ route: AdminLearningRoute }>(`/admin/routes/${id}`, payload);
        return res.data.route;
    },
    setRouteProjects: async (id: string, projects: AdminRouteProjectLink[]) => {
        const res = await api.put<{ projects: AdminRouteProjectLink[] }>(`/admin/routes/${id}/projects`, { projects });
        return res.data.projects;
    },
    listRouteNodes: async (routeId: string) => {
        const res = await api.get<{ nodes: AdminRouteNode[] }>(`/admin/routes/${routeId}/nodes`);
        return res.data.nodes;
    },
    upsertRouteNode: async (routeId: string, payload: Partial<AdminRouteNode>) => {
        const res = payload.id
            ? await api.put<{ node: AdminRouteNode }>(`/admin/routes/${routeId}/nodes/${payload.id}`, payload)
            : await api.post<{ node: AdminRouteNode }>(`/admin/routes/${routeId}/nodes`, payload);
        return res.data.node;
    },
    deleteRouteNode: async (nodeId: string) => {
        await api.delete(`/admin/routes/nodes/${encodeURIComponent(nodeId)}`);
    },
    listRouteBanners: async (routeId: string) => {
        const res = await api.get<{ banners: AdminRouteBanner[] }>(`/admin/routes/${routeId}/banners`);
        return res.data.banners;
    },
    upsertRouteBanner: async (routeId: string, payload: Partial<AdminRouteBanner>) => {
        const res = payload.id
            ? await api.put<{ banner: AdminRouteBanner }>(`/admin/routes/${routeId}/banners/${payload.id}`, payload)
            : await api.post<{ banner: AdminRouteBanner }>(`/admin/routes/${routeId}/banners`, payload);
        return res.data.banner;
    },
    deleteRouteBanner: async (bannerId: string) => {
        await api.delete(`/admin/routes/banners/${encodeURIComponent(bannerId)}`);
    },
    listSpellbook: async () => {
        const res = await api.get<{ cards: AdminSpellbookCard[] }>('/admin/spellbook');
        return res.data.cards;
    },
    upsertSpellbook: async (payload: Partial<AdminSpellbookCard>) => {
        const res = await api.post<{ card: AdminSpellbookCard }>('/admin/spellbook', payload);
        return res.data.card;
    },
    deleteSpellbook: async (slug: string) => {
        await api.delete(`/admin/spellbook/${encodeURIComponent(slug)}`);
    },
    getFolioAccess: async () => {
        const res = await api.get<{ mode: 'free' | 'premium' }>('/admin/folio/access');
        return res.data;
    },
    updateFolioAccess: async (mode: 'free' | 'premium') => {
        const res = await api.put<{ mode: 'free' | 'premium' }>('/admin/folio/access', { mode });
        return res.data;
    },
};
