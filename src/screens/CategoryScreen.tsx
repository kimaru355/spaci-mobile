import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { CATEGORY_BY_ID } from '../categories';
import { FileList } from '../components/FileList';
import { Bar, Chip, ChipRow, Empty, Header, Screen } from '../components/ui';
import { formatBytes, plural } from '../format';
import { CategoryId, FileGroup, GroupBy, Storage } from '../native/SpaciStorage';
import { useNav } from '../nav';
import { useStorage } from '../state/StorageContext';
import { useTheme } from '../theme';

type Mode = 'files' | GroupBy;

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'files', label: 'All files', hint: '' },
  { id: 'folder', label: 'By folder', hint: 'Folders with the most space first' },
  { id: 'size', label: 'By size', hint: 'Group files into size ranges' },
  { id: 'age', label: 'By age', hint: 'Find old files you forgot about' },
  { id: 'type', label: 'By extension', hint: 'File types, biggest first' },
];

export function CategoryScreen({ category }: { category: CategoryId | 'all' }) {
  const t = useTheme();
  const nav = useNav();
  const { dataVersion } = useStorage();
  const [mode, setMode] = useState<Mode>('files');
  const [groups, setGroups] = useState<FileGroup[] | null>(null);

  const meta = category === 'all' ? null : CATEGORY_BY_ID[category];
  const title = meta ? meta.label : 'All files';
  const color = meta?.color ?? t.primary;

  useEffect(() => {
    if (mode === 'files') {
      return;
    }
    let live = true;
    setGroups(null);
    Storage.groupFiles({ category, groupBy: mode }).then(g => live && setGroups(g));
    return () => {
      live = false;
    };
  }, [mode, category, dataVersion]);

  const maxBytes = groups?.reduce((m, g) => Math.max(m, g.bytes), 0) ?? 0;
  const hint = MODES.find(m => m.id === mode)?.hint;

  return (
    <Screen>
      <Header title={`${meta?.emoji ?? '🗂️'} ${title}`} onBack={nav.pop} />
      <ChipRow>
        {MODES.map(m => (
          <Chip key={m.id} label={m.label} active={mode === m.id} onPress={() => setMode(m.id)} />
        ))}
      </ChipRow>
      {mode === 'files' ? (
        <FileList query={{ category }} />
      ) : (
        <>
          <Text style={{ color: t.muted, fontSize: 12, marginHorizontal: 16, marginVertical: 8 }}>{hint}</Text>
          {groups === null ? (
            <Empty text="Grouping…" busy />
          ) : (
            <FlatList
              data={groups}
              keyExtractor={g => g.key}
              ListEmptyComponent={<Empty text="Nothing to group." />}
              contentContainerStyle={{ paddingBottom: 24 }}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() =>
                    nav.push({
                      name: 'files',
                      title: item.label,
                      subtitle: `${title} · ${plural(item.files, 'file')}`,
                      query: { category, groupBy: mode, groupKey: item.key },
                    })
                  }
                  style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: 6 }}>
                    <Text style={{ color: t.text, fontSize: 16, flex: 1 }} numberOfLines={1}>
                      {mode === 'folder' ? '📂 ' : ''}
                      {item.label}
                    </Text>
                    <Text style={{ color: t.text, fontWeight: '700' }}>{formatBytes(item.bytes)}</Text>
                  </View>
                  <Bar segments={[{ value: item.bytes, color }]} total={maxBytes} height={6} />
                  <Text style={{ color: t.muted, fontSize: 12, marginTop: 4 }}>
                    {plural(item.files, 'file')}
                  </Text>
                </Pressable>
              )}
            />
          )}
        </>
      )}
    </Screen>
  );
}
