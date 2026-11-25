import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert } from 'react-native';
import { ProgressModal } from '../components/ProgressModal';
import { formatBytes } from '../format';
import { DownloadProgress, Storage } from '../native/SpaciStorage';
import { CURRENT_VERSION, fetchLatest, isNewer, UpdateInfo } from '../update';

type Status = 'idle' | 'checking' | 'uptodate' | 'available' | 'error';

type Ctx = {
  status: Status;
  /** Set only when the server has a newer version than the one installed. */
  info: UpdateInfo | null;
  error: string | null;
  check(): Promise<void>;
  install(): Promise<void>;
};

const UpdateContext = createContext<Ctx | null>(null);

export function useUpdate(): Ctx {
  const v = useContext(UpdateContext);
  if (!v) {
    throw new Error('useUpdate must be used inside UpdateProvider');
  }
  return v;
}

type Phase = 'hidden' | 'downloading' | 'installing' | 'error';

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('idle');
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('hidden');
  const [dl, setDl] = useState<DownloadProgress>({ state: 'idle', done: 0, total: 0 });
  const [dlError, setDlError] = useState('');
  const [speed, setSpeed] = useState(0); // bytes per second
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (busy.current) {
      return;
    }
    setStatus('checking');
    setError(null);
    try {
      const latest = await fetchLatest();
      if (isNewer(latest.version, CURRENT_VERSION)) {
        setInfo(latest);
        setStatus('available');
      } else {
        setInfo(null);
        setStatus('uptodate');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  }, []);

  // One silent check per launch.
  useEffect(() => {
    check();
  }, [check]);

  const install = useCallback(async () => {
    if (!info || busy.current) {
      return;
    }
    // Android requires a one-time "install unknown apps" switch for the app doing the install.
    if (!(await Storage.canInstallApks())) {
      Alert.alert(
        'Allow Spaci to install updates',
        'Android needs you to switch on "Allow from this source" for Spaci. Turn it on, come back, and tap Update again.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open settings', onPress: () => Storage.openInstallSettings().catch(() => {}) },
        ],
      );
      return;
    }
    busy.current = true;
    setDlError('');
    setDl({ state: 'downloading', done: 0, total: info.size });
    setPhase('downloading');
    setSpeed(0);
    let last = { t: Date.now(), done: 0 };
    let ema = 0;
    const timer = setInterval(() => {
      Storage.getDownloadProgress().then(p => {
        setDl(p);
        const now = Date.now();
        const dt = (now - last.t) / 1000;
        if (dt >= 0.5) {
          const inst = Math.max(0, p.done - last.done) / dt;
          ema = ema === 0 ? inst : ema * 0.7 + inst * 0.3; // smooth out bursts
          last = { t: now, done: p.done };
          setSpeed(ema);
        }
      }, () => {});
    }, 250);
    try {
      const file = await Storage.downloadUpdate(info.apkUrl, info.sha256);
      clearInterval(timer);
      await Storage.installApk(file.path);
      setPhase('installing');
    } catch (e) {
      clearInterval(timer);
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('Cancelled')) {
        setPhase('hidden');
      } else {
        setDlError(msg);
        setPhase('error');
      }
    } finally {
      busy.current = false;
    }
  }, [info]);

  const value = useMemo(
    () => ({ status, info, error, check, install }),
    [status, info, error, check, install],
  );

  const total = dl.total || info?.size || 0;
  const fraction = dl.state === 'verifying' ? 1 : total > 0 ? Math.min(1, dl.done / total) : null;

  let modal: React.ReactNode = null;
  if (phase === 'downloading') {
    modal = (
      <ProgressModal
        visible
        title={`Downloading Spaci ${info?.version ?? ''}`}
        progress={fraction}
        lines={
          dl.state === 'verifying'
            ? ['Verifying download…']
            : [
                `Downloaded: ${formatBytes(dl.done)}`,
                `Total size: ${total > 0 ? formatBytes(total) : 'unknown'}`,
                `Speed: ${speed > 0 ? `${formatBytes(speed)}/s` : '—'}`,
              ]
        }
        buttons={[
          {
            label: 'Cancel',
            onPress: () => {
              Storage.cancelDownload().catch(() => {});
            },
          },
        ]}
      />
    );
  } else if (phase === 'installing') {
    modal = (
      <ProgressModal
        visible
        title="Ready to install"
        lines={[
          'Android’s installer should now be open. Tap Install to finish updating. Spaci will close and you can reopen it.',
        ]}
        onRequestClose={() => setPhase('hidden')}
        buttons={[{ label: 'Close', kind: 'primary', onPress: () => setPhase('hidden') }]}
      />
    );
  } else if (phase === 'error') {
    modal = (
      <ProgressModal
        visible
        title="Update failed"
        lines={[dlError || 'Something went wrong.']}
        onRequestClose={() => setPhase('hidden')}
        buttons={[
          { label: 'Close', onPress: () => setPhase('hidden') },
          { label: 'Try again', kind: 'primary', onPress: install },
        ]}
      />
    );
  }

  return (
    <UpdateContext.Provider value={value}>
      {children}
      {modal}
    </UpdateContext.Provider>
  );
}
