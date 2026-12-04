export function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Check IPv4 private / loopback / link-local ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  // IPv6 ULA / link-local
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
    return true;
  }

  return false;
}

export function validatePublicAppUrl(rawUrl: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Enter a valid URL starting with https:// (e.g. https://dinesync.urbanfork.in).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      error: 'Public QR base URL must use https:// or http://.',
    };
  }

  if (isPrivateOrLocalHostname(parsed.hostname)) {
    return {
      valid: false,
      error:
        'Production Table QR URLs cannot point to localhost, 127.0.0.1, or private LAN IP addresses. Enter your deployed public HTTPS domain.',
    };
  }

  return {
    valid: true,
    normalized: `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(
      /\/+$/,
      ''
    ),
  };
}

export function resolvePublicBaseUrl(params: {
  configuredUrl?: string | null;
  envUrl?: string | null;
  fallbackOrigin?: string | null;
  isProduction?: boolean;
}): {
  baseUrl: string;
  isPublicValid: boolean;
  warning: string | null;
} {
  const candidate =
    (params.configuredUrl && params.configuredUrl.trim()) ||
    (params.envUrl && params.envUrl.trim()) ||
    '';

  if (candidate) {
    const check = validatePublicAppUrl(candidate);
    if (check.valid && check.normalized) {
      return { baseUrl: check.normalized, isPublicValid: true, warning: null };
    }
  }

  const fallback = (params.fallbackOrigin || '').trim().replace(/\/+$/, '');
  if (fallback) {
    try {
      const parsed = new URL(fallback);
      if (!isPrivateOrLocalHostname(parsed.hostname)) {
        return {
          baseUrl: `${parsed.protocol}//${parsed.host}`,
          isPublicValid: true,
          warning: null,
        };
      }
    } catch {
      // ignore invalid fallback URL
    }
  }

  if (params.isProduction) {
    return {
      baseUrl: '',
      isPublicValid: false,
      warning:
        'Public domain required: configure Public App URL (e.g. https://your-app.vercel.app) before printing production Table QR codes. Localhost/LAN IPs are blocked.',
    };
  }

  return {
    baseUrl: fallback || 'http://localhost:3000',
    isPublicValid: false,
    warning:
      'Local preview origin detected. Set a public HTTPS domain below (or PUBLIC_APP_URL) before printing tabletop QR signs for real guests.',
  };
}

export function buildTableJoinUrl(baseUrl: string, qrToken: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  if (!cleanBase || !qrToken) return '';
  return `${cleanBase}/join/${encodeURIComponent(qrToken)}`;
}
