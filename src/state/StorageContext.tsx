import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import {
  DeviceStorage,
  ScanProgress,
  ScanSummary,
  Storage,
} from '../native/SpaciStorage';

type ScanKind = 'none' | 'root' | 'android';

type Ctx = {
  /** null until the first check finishes. */
  access: boolean | null;
  usageAccess: boolean;
  device: DeviceStorage | null;
  scanning: ScanKind;
  progress: ScanProgress;
  hasScanned: boolean;
  androidScanned: boolean;
  error: string | null;
  /** Bumps whenever indexed data changes (scan finished, files deleted). Screens reload on it. */
  dataVersion: number;
  requestAccess(): Promise<void>;
  rescan(): Promise<void>;
  scanAndroid(): Promise<ScanSummary | null>;
  notifyChanged(): void;
};

const EMPTY_PROGRESS: ScanProgress = { scanning: false, files: 0, bytes: 0, path: '' };

const StorageContext = createContext<Ctx | null>(null);

export function useStorage(): Ctx {
  const v = useContext(StorageContext);
  if (!v) {
    throw new Error('useStorage must be used inside StorageProvider');
  }
  return v;
}

export function StorageProvider({ children }: { children: React.ReactNode }) {
  const [access, setAccess] = useState<boolean | null>(null);
  const [usageAccess, setUsageAccess] = useState(false);
  const [device, setDevice] = useState<DeviceStorage | null>(null);
  const [scanning, setScanning] = useState<ScanKind>('none');
  const [progress, setProgress] = useState<ScanProgress>(EMPTY_PROGRESS);
  const [hasScanned, setHasScanned] = useState(false);
  const [androidScanned, setAndroidScanned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const busy = useRef(false);

  const refreshAccess = useCallback(async () => {
    const [a, u] = await Promise.all([Storage.hasStorageAccess(), Storage.hasUsageAccess()]);
    setAccess(a);
    setUsageAccess(u);
    return a;
  }, []);

  const refreshDevice = useCallback(async () => {
    try {
      setDevice(await Storage.getDeviceStorage());
    } catch {
      // Non-fatal: the breakdown still works without the totals.
    }
  }, []);

  const notifyChanged = useCallback(() => {
    setDataVersion(v => v + 1);
    refreshDevice();
  }, [refreshDevice]);

  const runScan = useCallback(
    async (kind: 'root' | 'android'): Promise<ScanSummary | null> => {
      if (busy.current) {
        return null;
      }
      busy.current = true;
      setError(null);
      setScanning(kind);
      setProgress({ ...EMPTY_PROGRESS, scanning: true });
      const timer = setInterval(() => {
        Storage.getScanProgress().then(setProgress, () => {});
      }, 300);
      try {
        const summary = await (kind === 'root' ? Storage.scan() : Storage.scanAndroidFolder());
        if (kind === 'root') {
          setHasScanned(true);
        } else {
          setAndroidScanned(true);
        }
        notifyChanged();
        return summary;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        clearInterval(timer);
        busy.current = false;
        setScanning('none');
      }
    },
    [notifyChanged],
  );

  const rescan = useCallback(async () => {
    await runScan('root');
  }, [runScan]);

  const scanAndroid = useCallback(() => runScan('android'), [runScan]);

  const requestAccess = useCallback(async () => {
    if (Platform.OS !== 'android') {
      return;
    }
    if (Number(Platform.Version) >= 30) {
      await Storage.openStorageAccessSettings();
    } else {
      const res = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
        PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
      ]);
      if (Object.values(res).includes('never_ask_again')) {
        await Storage.openStorageAccessSettings();
      }
      await refreshAccess();
    }
  }, [refreshAccess]);

  // Check permissions on launch and every time the user comes back from system settings.
  useEffect(() => {
    refreshAccess().catch(() => setAccess(false));
    refreshDevice();
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        refreshAccess().catch(() => {});
        refreshDevice();
      }
    });
    return () => sub.remove();
  }, [refreshAccess, refreshDevice]);

  // First scan starts automatically once we are allowed to read storage.
  useEffect(() => {
    if (access && !hasScanned && !busy.current) {
      runScan('root');
    }
  }, [access, hasScanned, runScan]);

  const value = useMemo<Ctx>(
    () => ({
      access,
      usageAccess,
      device,
      scanning,
      progress,
      hasScanned,
      androidScanned,
      error,
      dataVersion,
      requestAccess,
      rescan,
      scanAndroid,
      notifyChanged,
    }),
    [
      access,
      usageAccess,
      device,
      scanning,
      progress,
      hasScanned,
      androidScanned,
      error,
      dataVersion,
      requestAccess,
      rescan,
      scanAndroid,
      notifyChanged,
    ],
  );

  return <StorageContext.Provider value={value}>{children}</StorageContext.Provider>;
}
