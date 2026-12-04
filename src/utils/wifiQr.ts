export type WifiSecurityType = 'WPA' | 'WEP' | 'nopass';

export interface WifiConfig {
  ssid: string;
  security: WifiSecurityType;
  password: string;
  hidden: boolean;
}

/**
 * Escapes special characters per the ZXing / Android / iOS Wi-Fi QR specification:
 * Backslash (\), semicolon (;), comma (,), colon (:), and double quote (") must be escaped with \.
 */
export function escapeWifiQrField(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

export function buildWifiQrPayload(config: WifiConfig): string {
  const ssid = config.ssid.trim();
  const security: WifiSecurityType =
    config.security === 'WEP' || config.security === 'nopass' ? config.security : 'WPA';
  const escapedSsid = escapeWifiQrField(ssid);
  const hiddenFlag = config.hidden ? 'true' : 'false';

  if (security === 'nopass') {
    return `WIFI:T:nopass;S:${escapedSsid};H:${hiddenFlag};;`;
  }

  const escapedPassword = escapeWifiQrField(config.password);
  return `WIFI:T:${security};S:${escapedSsid};P:${escapedPassword};H:${hiddenFlag};;`;
}

export function validateWifiConfig(config: Partial<WifiConfig>): {
  valid: boolean;
  error?: string;
  normalized?: WifiConfig;
} {
  const ssid = (config.ssid ?? '').trim();
  const security: WifiSecurityType =
    config.security === 'WEP' || config.security === 'nopass' ? config.security : 'WPA';
  const password = config.password ?? '';
  const hidden = Boolean(config.hidden);

  if (!ssid || ssid.length > 64) {
    return { valid: false, error: 'Wi-Fi network name (SSID) must be 1 to 64 characters.' };
  }
  if (security !== 'nopass' && password.length < 4) {
    return {
      valid: false,
      error: `Password is required for ${security} networks (at least 4 characters).`,
    };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Wi-Fi password cannot exceed 128 characters.' };
  }

  return {
    valid: true,
    normalized: {
      ssid,
      security,
      password: security === 'nopass' ? '' : password,
      hidden,
    },
  };
}
