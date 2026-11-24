import { version as currentVersion } from '../package.json';

const SITE = 'https://spaci-mobile.pcstack.top';
export const UPDATE_URL = `${SITE}/latest.json`;

export type UpdateInfo = {
  version: string;
  versionCode: number;
  apkUrl: string;
  sha256: string;
  size: number;
  date: string;
  notes: string[];
};

export const CURRENT_VERSION: string = currentVersion;

/** True when `a` is a higher MAJOR.MINOR.PATCH than `b`. */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0);
  const pb = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) {
      return (pa[i] ?? 0) > (pb[i] ?? 0);
    }
  }
  return false;
}

/** Fetches the latest release manifest. Throws on network or format problems. */
export async function fetchLatest(): Promise<UpdateInfo> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(`${UPDATE_URL}?t=${Date.now()}`, {
      signal: ctl.signal,
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) {
      throw new Error(`Update server returned ${res.status}`);
    }
    const j = (await res.json()) as Partial<UpdateInfo>;
    if (
      typeof j.version !== 'string' ||
      typeof j.apkUrl !== 'string' ||
      typeof j.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(j.sha256)
    ) {
      throw new Error('Update information is malformed');
    }
    // Only ever download from our own site.
    if (!j.apkUrl.startsWith(`${SITE}/`)) {
      throw new Error('Update points to an unexpected address');
    }
    return {
      version: j.version,
      versionCode: Number(j.versionCode) || 0,
      apkUrl: j.apkUrl,
      sha256: j.sha256,
      size: Number(j.size) || 0,
      date: j.date ?? '',
      notes: Array.isArray(j.notes) ? j.notes.map(String) : [],
    };
  } finally {
    clearTimeout(timer);
  }
}
