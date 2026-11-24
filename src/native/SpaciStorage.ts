import { NativeModules } from 'react-native';

export type CategoryId =
  | 'images'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'documents'
  | 'apks'
  | 'archives'
  | 'other';

export type GroupBy = 'folder' | 'size' | 'age' | 'type';
export type SortBy = 'size' | 'date' | 'name';

export type DeviceStorage = {
  root: string;
  total: number;
  free: number;
  used: number;
};

export type ScanProgress = {
  scanning: boolean;
  files: number;
  bytes: number;
  path: string;
};

export type ScanSummary = {
  files: number;
  bytes: number;
  restrictedFolders: number;
};

export type BreakdownRow = {
  name: string;
  path: string;
  bytes: number;
  files: number;
  isDir: boolean;
  /** Only true for the Android folder before the user scans it. */
  notScanned: boolean;
  category?: CategoryId;
  modified?: number;
};

export type FolderBreakdown = {
  path: string;
  name: string;
  parent: string | null;
  totalBytes: number;
  totalFiles: number;
  directFiles: number;
  directBytes: number;
  androidScanned: boolean;
  restrictedFolders: number;
  children: BreakdownRow[];
};

export type CategoryTotal = {
  category: CategoryId;
  files: number;
  bytes: number;
};

export type FileQuery = {
  category?: CategoryId | 'all';
  underPath?: string;
  groupBy?: GroupBy;
  groupKey?: string;
  search?: string;
  sortBy?: SortBy;
  ascending?: boolean;
  limit?: number;
  offset?: number;
};

export type FileItem = {
  path: string;
  name: string;
  /** Folder relative to internal storage, e.g. "/DCIM/Camera". */
  folder: string;
  size: number;
  modified: number;
  category: CategoryId;
};

export type FileQueryResult = {
  total: number;
  bytes: number;
  files: FileItem[];
};

export type FileGroup = {
  key: string;
  label: string;
  files: number;
  bytes: number;
};

export type AppInfo = {
  packageName: string;
  label: string;
  appBytes: number;
  dataBytes: number;
  cacheBytes: number;
  totalBytes: number;
  system: boolean;
  /** false when usage access is missing and only the APK size is known. */
  detailed: boolean;
};

export type DeleteProgress = {
  running: boolean;
  files: number;
  bytes: number;
  failed: number;
  /** Estimated from the scan; 0 when unknown (e.g. an unscanned folder). */
  totalFiles: number;
  totalBytes: number;
  path: string;
};

export type DeleteResult = {
  deleted: number;
  failed: number;
  freed: number;
  cancelled: boolean;
};

export type DownloadProgress = {
  state: 'idle' | 'downloading' | 'verifying' | 'done' | 'error';
  done: number;
  total: number;
};

type NativeApi = {
  hasStorageAccess(): Promise<boolean>;
  openStorageAccessSettings(): Promise<void>;
  hasUsageAccess(): Promise<boolean>;
  openUsageAccessSettings(): Promise<void>;
  getDeviceStorage(): Promise<DeviceStorage>;
  getScanProgress(): Promise<ScanProgress>;
  scan(): Promise<ScanSummary>;
  scanAndroidFolder(): Promise<ScanSummary>;
  getFolderBreakdown(path: string | null): Promise<FolderBreakdown>;
  getCategoryTotals(): Promise<CategoryTotal[]>;
  groupFiles(opt: { category?: string; groupBy: GroupBy }): Promise<FileGroup[]>;
  queryFiles(opt: FileQuery): Promise<FileQueryResult>;
  startDelete(paths: string[]): Promise<DeleteResult>;
  getDeleteProgress(): Promise<DeleteProgress>;
  cancelDelete(): Promise<void>;
  /** Foreground service + wake lock + live notification so the delete survives leaving the app. */
  setBackgroundMode(on: boolean): Promise<void>;
  downloadUpdate(url: string, sha256: string | null): Promise<{ path: string; size: number }>;
  getDownloadProgress(): Promise<DownloadProgress>;
  cancelDownload(): Promise<void>;
  canInstallApks(): Promise<boolean>;
  openInstallSettings(): Promise<void>;
  installApk(path: string): Promise<void>;
  openFile(path: string): Promise<void>;
  getInstalledApps(): Promise<AppInfo[]>;
  openAppSettings(packageName: string): Promise<void>;
  uninstallApp(packageName: string): Promise<void>;
};

const native = NativeModules.SpaciStorage as NativeApi | undefined;

if (!native) {
  throw new Error(
    'SpaciStorage native module is missing. Rebuild the Android app from Android Studio.',
  );
}

export const Storage: NativeApi = native;
