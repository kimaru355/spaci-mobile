import { useEffect, useState } from 'react';
import { FolderBreakdown, Storage } from '../native/SpaciStorage';
import { useStorage } from '../state/StorageContext';

/** Loads a folder breakdown from the in-memory index and reloads when data changes. */
export function useBreakdown(path: string | null) {
  const { dataVersion, hasScanned } = useStorage();
  const [data, setData] = useState<FolderBreakdown | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasScanned) {
      return;
    }
    let live = true;
    Storage.getFolderBreakdown(path).then(
      d => live && setData(d),
      e => live && setError(String(e?.message ?? e)),
    );
    return () => {
      live = false;
    };
  }, [path, dataVersion, hasScanned]);

  return { data, error };
}
