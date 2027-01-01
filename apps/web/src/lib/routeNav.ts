/**
 * Shared hierarchical navigation helpers preserving Learn -> Route -> Course -> Chapter / Project / Folio origin.
 * Prevents nested pages from discarding route context and bouncing learners back to `/courses`.
 */

export type NavOriginState = {
  fromPath?: string;
  fromLabel?: string;
  routeSlug?: string | null;
  routeTitle?: string | null;
};

export function readNavOrigin(state: unknown, search = ''): NavOriginState {
  const s = (state && typeof state === 'object' ? state : {}) as Record<string, unknown>;
  const params = new URLSearchParams(search || '');
  const queryRoute = params.get('route');

  const routeSlug =
    typeof s.routeSlug === 'string' && s.routeSlug.trim()
      ? s.routeSlug.trim()
      : queryRoute?.trim() || null;

  const routeTitle =
    typeof s.routeTitle === 'string' && s.routeTitle.trim()
      ? s.routeTitle.trim()
      : null;

  const fromPath =
    typeof s.fromPath === 'string' && s.fromPath.startsWith('/')
      ? s.fromPath
      : undefined;

  const fromLabel =
    typeof s.fromLabel === 'string' && s.fromLabel.trim()
      ? s.fromLabel.trim()
      : undefined;

  return { fromPath, fromLabel, routeSlug, routeTitle };
}

export function buildRouteOriginState(routeSlug: string, routeTitle?: string | null): NavOriginState {
  const label = routeTitle?.trim() || 'Route';
  return {
    fromPath: `/routes/${encodeURIComponent(routeSlug)}`,
    fromLabel: label,
    routeSlug,
    routeTitle: label,
  };
}

export function resolveCourseBackTarget(opts: {
  origin: NavOriginState;
  routeSlug?: string | null;
  routeTitle?: string | null;
}): { path: string; label: string; routeSlug: string | null; routeTitle: string | null } {
  const effectiveRouteSlug = opts.origin.routeSlug || opts.routeSlug || null;
  const effectiveRouteTitle = opts.origin.routeTitle || opts.routeTitle || null;

  if (opts.origin.fromPath) {
    return {
      path: opts.origin.fromPath,
      label: opts.origin.fromLabel ? `Back to ${opts.origin.fromLabel}` : 'Back',
      routeSlug: effectiveRouteSlug,
      routeTitle: effectiveRouteTitle,
    };
  }

  if (effectiveRouteSlug) {
    return {
      path: `/routes/${encodeURIComponent(effectiveRouteSlug)}`,
      label: effectiveRouteTitle ? `Back to ${effectiveRouteTitle}` : 'Back to route',
      routeSlug: effectiveRouteSlug,
      routeTitle: effectiveRouteTitle,
    };
  }

  return {
    path: '/courses',
    label: 'Back to courses',
    routeSlug: null,
    routeTitle: null,
  };
}

export function resolveChapterBackTarget(opts: {
  origin: NavOriginState;
  coursePathSlug?: string | null;
  courseTitle?: string | null;
  routeSlug?: string | null;
  routeTitle?: string | null;
}): { path: string; label: string; state?: NavOriginState } {
  const effectiveRouteSlug = opts.origin.routeSlug || opts.routeSlug || null;
  const effectiveRouteTitle = opts.origin.routeTitle || opts.routeTitle || null;

  if (opts.origin.fromPath) {
    return {
      path: opts.origin.fromPath,
      label: opts.origin.fromLabel ? `Back to ${opts.origin.fromLabel}` : 'Back',
      state: effectiveRouteSlug
        ? buildRouteOriginState(effectiveRouteSlug, effectiveRouteTitle)
        : undefined,
    };
  }

  if (opts.coursePathSlug) {
    return {
      path: `/course/${encodeURIComponent(String(opts.coursePathSlug))}/chapters`,
      label: opts.courseTitle ? `Back to ${opts.courseTitle}` : 'Back to course',
      state: effectiveRouteSlug
        ? buildRouteOriginState(effectiveRouteSlug, effectiveRouteTitle)
        : undefined,
    };
  }

  if (effectiveRouteSlug) {
    return {
      path: `/routes/${encodeURIComponent(effectiveRouteSlug)}`,
      label: effectiveRouteTitle ? `Back to ${effectiveRouteTitle}` : 'Back to route',
    };
  }

  return { path: '/courses', label: 'Back to Learn' };
}
