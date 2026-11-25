import { useCallback, useEffect } from 'react';
import { formatBytes, plural } from '../format';
import { BreakdownRow } from '../native/SpaciStorage';
import { useDelete } from '../state/DeleteContext';
import { useStorage } from '../state/StorageContext';
import { confirmDelete, SelectionState } from './Selection';

/** Confirm + delete whichever breakdown rows are selected; clears the selection after any data change. */
export function useDeleteSelected(
  rows: BreakdownRow[],
  selection: SelectionState,
  isSelectable: (r: BreakdownRow) => boolean = () => true,
) {
  const { deleteItems } = useDelete();
  const { dataVersion } = useStorage();
  const { clear, selectAll } = selection;

  useEffect(() => {
    clear();
  }, [dataVersion, clear]);

  const chosen = rows.filter(r => selection.selected.has(r.path));
  const bytes = chosen.reduce((s, r) => s + r.bytes, 0);

  const onDelete = useCallback(() => {
    const folders = chosen.filter(r => r.isDir).length;
    const files = chosen.length - folders;
    const parts = [
      folders > 0 ? plural(folders, 'folder') : '',
      files > 0 ? plural(files, 'file') : '',
    ].filter(Boolean);
    confirmDelete({
      title: `Delete ${plural(chosen.length, 'item')}?`,
      message: `${parts.join(' and ')} (${formatBytes(bytes)}) will be permanently deleted, including everything inside the folders. This cannot be undone.`,
      onConfirm: () => {
        deleteItems(chosen.map(r => r.path));
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen.map(r => r.path).join('|'), bytes, deleteItems]);

  const selectable = rows.filter(isSelectable);
  const allSelected = selectable.length > 0 && chosen.length === selectable.length;
  const onSelectAll = () => selectAll(selectable.map(r => r.path));

  return { count: chosen.length, bytes, allSelected, onSelectAll, onDelete };
}
