/**
 * This browser's device id and traits, sent with API calls (X-Device-Id,
 * X-Device-Info) so staff can see which devices an account uses and a test
 * can't quietly continue on another device. The id is a SHA-256 of stable
 * browser and hardware traits (not of anything personal); it is cached for the
 * session. Nothing here blocks a request if it fails.
 */

let cached: Promise<{ id: string; info: string } | null> | null = null;
let cachedSync: { id: string; info: string } | null = null;

function traits() {
  const n = navigator as Navigator & { deviceMemory?: number; userAgentData?: { platform?: string } };
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null;
    // Firefox reports the real renderer through RENDERER (its debug extension is deprecated).
    const ext = /firefox/i.test(navigator.userAgent) ? null : gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl) gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch { /* no WebGL */ }
  const screens = (window.screen as Screen & { isExtended?: boolean }).isExtended ? 2 : 1;
  return {
    stable: [n.userAgent, n.language, n.hardwareConcurrency, n.deviceMemory ?? '', screen.width, screen.height, screen.colorDepth,
      window.devicePixelRatio, Intl.DateTimeFormat().resolvedOptions().timeZone, n.maxTouchPoints, gpu].join('|'),
    info: {
      platform: n.userAgentData?.platform || undefined,
      screen: `${screen.width}x${screen.height}`,
      screens,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      language: n.language,
    },
  };
}

async function sha256(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** { id, info } for the request headers, or null where the browser can't hash (old browsers, insecure origins). */
export function deviceIdentity(): Promise<{ id: string; info: string } | null> {
  cached ??= (async () => {
    try {
      if (!crypto?.subtle) return null;
      const t = traits();
      const result = { id: await sha256(t.stable), info: JSON.stringify(t.info) };
      cachedSync = result;
      return result;
    } catch {
      return null;
    }
  })();
  return cached;
}

/** Returns the already-computed device identity synchronously (for pagehide keepalive). */
export function peekDeviceIdentity(): { id: string; info: string } | null {
  return cachedSync;
}

/** Whether the browser reports a second display right now (Chrome, Edge). */
export const hasExtendedDisplay = () => Boolean((window.screen as Screen & { isExtended?: boolean }).isExtended);

/** Adds the device headers to an outgoing request's headers. */
export async function addDeviceHeaders(headers: { set?: (k: string, v: string) => void } & Record<string, unknown>) {
  const d = await deviceIdentity();
  if (!d) return;
  if (typeof headers.set === 'function') { headers.set('X-Device-Id', d.id); headers.set('X-Device-Info', d.info); }
  else { headers['X-Device-Id'] = d.id; headers['X-Device-Info'] = d.info; }
}
