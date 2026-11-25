import React from 'react';
import { FlatList, View } from 'react-native';
import { BreakdownItem } from '../components/BreakdownRows';
import { confirmDelete, SelectionBar, useSelection } from '../components/Selection';
import { Button, Empty, Header, Notice, Screen } from '../components/ui';
import { useDeleteSelected } from '../components/useDeleteSelected';
import { formatBytes, plural } from '../format';
import { useNav } from '../nav';
import { useDelete } from '../state/DeleteContext';
import { useBreakdown } from './useBreakdown';

export function FolderScreen({ path }: { path: string }) {
  const nav = useNav();
  const { deleteItems } = useDelete();
  const { data } = useBreakdown(path);
  const selection = useSelection();
  const sel = useDeleteSelected(data?.children ?? [], selection);
  const max = data?.children.reduce((m, c) => Math.max(m, c.bytes), 0) ?? 0;

  const deleteWholeFolder = () => {
    if (!data) {
      return;
    }
    confirmDelete({
      title: `Delete "${data.name}"?`,
      message: `This permanently deletes the folder and its ${plural(data.totalFiles, 'file')} (${formatBytes(data.totalBytes)}). It cannot be undone.`,
      onConfirm: async () => {
        const r = await deleteItems([path]);
        if (r && !r.cancelled && r.failed === 0) {
          nav.pop(); // the folder is gone
        }
      },
    });
  };

  return (
    <Screen>
      <Header
        title={data?.name ?? '…'}
        subtitle={data ? `${formatBytes(data.totalBytes)} · ${plural(data.totalFiles, 'file')} · long-press to select` : undefined}
        onBack={nav.pop}
      />
      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 8 }}>
        <Button
          label="See all files"
          kind="secondary"
          onPress={() =>
            nav.push({
              name: 'files',
              title: data?.name ?? 'Files',
              subtitle: 'All files in this folder',
              query: { category: 'all', underPath: path },
            })
          }
          style={{ marginRight: 8 }}
        />
        <Button label="Delete folder" kind="danger" onPress={deleteWholeFolder} />
      </View>
      {data && data.restrictedFolders > 0 ? (
        <Notice>
          Android blocks apps from reading {plural(data.restrictedFolders, 'folder')} here, so the
          totals may be lower than the real size.
        </Notice>
      ) : null}
      <FlatList
        data={data?.children ?? []}
        keyExtractor={r => r.path}
        extraData={selection.selected}
        ListEmptyComponent={data ? <Empty text="This folder is empty." /> : <Empty text="Loading…" busy />}
        renderItem={({ item }) => <BreakdownItem row={item} max={max} selection={selection} />}
        contentContainerStyle={{ paddingBottom: selection.selecting ? 150 : 24 }}
      />
      {selection.selecting ? (
        <SelectionBar
          count={sel.count}
          bytes={sel.bytes}
          allSelected={sel.allSelected}
          onSelectAll={sel.onSelectAll}
          onClear={selection.clear}
          onDelete={sel.onDelete}
          insetBottom
        />
      ) : null}
    </Screen>
  );
}
