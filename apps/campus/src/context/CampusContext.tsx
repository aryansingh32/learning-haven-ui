import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, fetchPublicCollege, loadSession, onSessionChange, signOut as clearSession, type PublicCollege, type Session } from '@/api/client';
import { hostCollegeSlug } from '@/lib/collegeHost';
import type { Me, Membership, Permission } from '@/api/types';

export const DEFAULT_BRAND_COLOR = '#2A63BC';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(color: string | null | undefined): color is string {
  return Boolean(color && HEX_COLOR_RE.test(color));
}

function channelLuminance(byte: number): number {
  const srgb = byte / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const clean = hex.slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getBrandForeground(hex: string): '#171A35' | '#ffffff' {
  const whiteContrast = contrastRatio(hex, '#ffffff');
  const inkContrast = contrastRatio(hex, '#171A35');
  return inkContrast > whiteContrast ? '#171A35' : '#ffffff';
}

export function getSafeRingColor(hex: string): string {
  return contrastRatio(hex, '#ffffff') >= 3 ? hex : DEFAULT_BRAND_COLOR;
}

interface CampusState {
  session: Session | null;
  me: Me | undefined;
  loadingMe: boolean;
  collegeLookupFailed: boolean;
  retryingCollegeLookup: boolean;
  retryCollegeLookup: () => void;
  /** Colleges where this person has staff permissions matching the current subdomain. */
  staffOrgs: Membership[];
  /** All active college staff memberships (used only on apex portal launcher). */
  allStaffOrgs: Membership[];
  signOut: () => void;
  /** On a college's own address (vit.forge.com): its slug, and its branding once loaded (null = no such college). */
  hostSlug: string | null;
  hostCollege: PublicCollege | null | undefined;
}

const CampusContext = createContext<CampusState | null>(null);

export function CampusProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(loadSession());
  const queryClient = useQueryClient();

  useEffect(() => onSessionChange((s) => {
    setSession(s);
    if (!s) queryClient.clear();
  }), [queryClient]);

  const meQuery = useQuery({
    queryKey: ['me', session?.email],
    queryFn: () => api<Me>('/me'),
    enabled: Boolean(session),
    staleTime: 60_000,
  });

  const hostQuery = useQuery({
    queryKey: ['host-college', hostCollegeSlug],
    queryFn: () => fetchPublicCollege(hostCollegeSlug!),
    enabled: Boolean(hostCollegeSlug),
    staleTime: 5 * 60_000,
  });

  const { refetch: refetchMe } = meQuery;
  const { refetch: refetchHost } = hostQuery;
  const collegeLookupFailed = (Boolean(session) && meQuery.isError && !meQuery.data)
    || (Boolean(hostCollegeSlug) && hostQuery.isError && hostQuery.data === undefined);
  const retryingCollegeLookup = meQuery.isFetching || hostQuery.isFetching;

  const allStaffOrgs = (meQuery.data?.memberships ?? []).filter(
    (m) => m.type === 'college' && m.permissions.length > 0,
  );
  const value = useMemo<CampusState>(() => ({
    session,
    me: meQuery.data,
    loadingMe: Boolean(session && meQuery.isLoading) || Boolean(hostCollegeSlug && hostQuery.isLoading),
    collegeLookupFailed,
    retryingCollegeLookup,
    retryCollegeLookup: () => {
      if (session) void refetchMe();
      if (hostCollegeSlug) void refetchHost();
    },
    // Strict subdomain enforcement: workspaces are accessible ONLY through their college's subdomain.
    staffOrgs: hostCollegeSlug ? allStaffOrgs.filter((m) => m.slug === hostCollegeSlug) : [],
    allStaffOrgs,
    signOut: clearSession,
    hostSlug: hostCollegeSlug,
    hostCollege: hostQuery.data,
  }), [session, meQuery.data, meQuery.isLoading, hostQuery.isLoading, hostQuery.data, collegeLookupFailed, retryingCollegeLookup, refetchMe, refetchHost]);

  return <CampusContext.Provider value={value}>{children}</CampusContext.Provider>;
}

export function useCampus() {
  const ctx = useContext(CampusContext);
  if (!ctx) throw new Error('useCampus must be used inside CampusProvider');
  return ctx;
}

/** The college currently open in the portal, its permissions and a `can()` check. */
export function useOrg(orgId: string | undefined) {
  const { staffOrgs } = useCampus();
  const membership = staffOrgs.find((m) => m.orgId === orgId);
  const can = (p: Permission) => Boolean(membership?.permissions.includes(p));
  return { membership, can };
}

/** Apply a college's brand colour to the accent tokens with WCAG-safe foreground & focus ring. */
export function useBrandColor(color: string | null | undefined) {
  useEffect(() => {
    const root = document.documentElement;
    if (isValidHexColor(color)) {
      root.style.setProperty('--brand', color);
      root.style.setProperty('--color-primary-foreground', getBrandForeground(color));
      root.style.setProperty('--color-ring', getSafeRingColor(color));
    } else {
      root.style.removeProperty('--brand');
      root.style.removeProperty('--color-primary-foreground');
      root.style.removeProperty('--color-ring');
    }
    return () => {
      root.style.removeProperty('--brand');
      root.style.removeProperty('--color-primary-foreground');
      root.style.removeProperty('--color-ring');
    };
  }, [color]);
}
