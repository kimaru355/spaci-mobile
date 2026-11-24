import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PermissionsAndroid, Platform, Text } from 'react-native';
import { ProgressModal } from '../components/ProgressModal';
import { formatBytes, formatCount, plural } from '../format';
import { DeleteProgress, DeleteResult, Storage } from '../native/SpaciStorage';
import { useTheme } from '../theme';
import { useStorage } from './StorageContext';

type Ctx = {
  /** Deletes files and/or whole folders, showing a progress dialog. Resolves when finished. */
  deleteItems(paths: string[]): Promise<DeleteResult | null>;
};

const DeleteContext = createContext<Ctx | null>(null);

export function useDelete(): Ctx {
  const v = useContext(DeleteContext);
  if (!v) {
    throw new Error('useDelete must be used inside DeleteProvider');
  }
  return v;
}

const EMPTY: DeleteProgress = {
  running: true,
  files: 0,
  bytes: 0,
  failed: 0,
  totalFiles: 0,
  totalBytes: 0,
  path: '',
};

export function DeleteProvider({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  const { notifyChanged } = useStorage();
  const [visible, setVisible] = useState(false);
  const [phase, setPhase] = useState<'running' | 'done'>('running');
  const [progress, setProgress] = useState<DeleteProgress>(EMPTY);
  const [result, setResult] = useState<DeleteResult | null>(null);
  const [awake, setAwake] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const busy = useRef(false);

  /** "Keep awake": run as a foreground service with a live notification so you can leave the app. */
  const toggleAwake = useCallback(async () => {
    const next = !awake;
    if (next && Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      // Needed for the progress notification to show. The delete still keeps running if denied.
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(
        () => {},
      );
    }
    try {
      await Storage.setBackgroundMode(next);
      setAwake(next);
    } catch {
      setAwake(false);
    }
  }, [awake]);

  const deleteItems = useCallback(
    async (paths: string[]): Promise<DeleteResult | null> => {
      if (busy.current || paths.length === 0) {
        return null;
      }
      busy.current = true;
      setProgress(EMPTY);
      setResult(null);
      setCancelling(false);
      setAwake(false);
      setPhase('running');
      setVisible(true);
      const timer = setInterval(() => {
        Storage.getDeleteProgress().then(setProgress, () => {});
      }, 250);
      let res: DeleteResult;
      try {
        res = await Storage.startDelete(paths);
      } catch (e) {
        res = { deleted: 0, failed: paths.length, freed: 0, cancelled: false };
      } finally {
        clearInterval(timer);
      }
      // The native side already stopped the service; make sure it is off either way.
      Storage.setBackgroundMode(false).catch(() => {});
      setAwake(false);
      setResult(res);
      setPhase('done');
      busy.current = false;
      notifyChanged();
      return res;
    },
    [notifyChanged],
  );

  const value = useMemo(() => ({ deleteItems }), [deleteItems]);

  const fraction =
    progress.totalBytes > 0
      ? Math.min(1, progress.bytes / progress.totalBytes)
      : progress.totalFiles > 0
        ? Math.min(1, progress.files / progress.totalFiles)
        : null;

  let body: React.ReactNode;
  if (phase === 'running') {
    const lines = [
      progress.totalFiles > 0
        ? `${formatCount(progress.files)} of ${formatCount(progress.totalFiles)} files · ${formatBytes(progress.bytes)} of ${formatBytes(progress.totalBytes)}`
        : `${formatCount(progress.files)} files · ${formatBytes(progress.bytes)} freed`,
    ];
    if (progress.failed > 0) {
      lines.push(`${plural(progress.failed, 'item')} could not be deleted`);
    }
    if (progress.path) {
      lines.push(progress.path);
    }
    body = (
      <ProgressModal
        visible={visible}
        title={cancelling ? 'Stopping…' : 'Deleting…'}
        progress={fraction}
        lines={lines}
        buttons={[
          {
            label: awake ? 'Awake: on' : 'Keep awake',
            kind: awake ? 'primary' : 'secondary',
            onPress: toggleAwake,
          },
          {
            label: cancelling ? 'Stopping…' : 'Cancel',
            kind: 'secondary',
            disabled: cancelling,
            onPress: () => {
              setCancelling(true);
              Storage.cancelDelete().catch(() => {});
            },
          },
        ]}>
        <Text style={{ color: t.muted, fontSize: 12, marginTop: 14, lineHeight: 17 }}>
          {awake
            ? 'Running in the background. Progress is shown in a notification, so you can leave Spaci or turn off the screen. Tap "Awake: on" to switch off.'
            : 'Tap "Keep awake" for big deletes: the delete keeps going in the background with a live notification.'}
        </Text>
      </ProgressModal>
    );
  } else {
    const r = result;
    const lines: string[] = [];
    if (r) {
      lines.push(`Freed ${formatBytes(r.freed)} · ${plural(r.deleted, 'file')} deleted`);
      if (r.failed > 0) {
        lines.push(`${plural(r.failed, 'item')} could not be deleted (in use or protected).`);
      }
    }
    body = (
      <ProgressModal
        visible={visible}
        title={r?.cancelled ? 'Stopped' : 'Done'}
        lines={lines}
        onRequestClose={() => setVisible(false)}
        buttons={[{ label: 'Close', kind: 'primary', onPress: () => setVisible(false) }]}
      />
    );
  }

  return (
    <DeleteContext.Provider value={value}>
      {children}
      {body}
    </DeleteContext.Provider>
  );
}
