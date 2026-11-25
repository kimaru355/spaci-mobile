import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CATEGORY_BY_ID } from '../categories';
import { formatBytes, formatDate, plural } from '../format';
import { FileItem, FileQuery, SortBy, Storage } from '../native/SpaciStorage';
import { useStorage } from '../state/StorageContext';
import { useTheme } from '../theme';
import { useDelete } from '../state/DeleteContext';
import { confirmDelete, SelectionBar } from './Selection';
import { Chip, ChipRow, Empty } from './ui';

const PAGE = 200;

const SORTS: { id: SortBy; label: string }[] = [
  { id: 'size', label: 'Biggest' },
  { id: 'date', label: 'Newest' },
  { id: 'name', label: 'Name' },
];

export function FileRow({
  item,
  selected,
  selecting,
  onPress,
  onLongPress,
}: {
  item: FileItem;
  selected: boolean;
  selecting: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const t = useTheme();
  const meta = CATEGORY_BY_ID[item.category];
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={[styles.row, { backgroundColor: selected ? t.chip : 'transparent' }]}>
      <View style={[styles.thumb, { backgroundColor: t.chip }]}>
        {item.category === 'images' ? (
          <Image
            source={{ uri: `file://${item.path}` }}
            style={styles.thumbImg}
            resizeMode="cover"
          />
        ) : (
          <Text style={{ fontSize: 22 }}>{meta.emoji}</Text>
        )}
      </View>
      <View style={{ flex: 1, marginHorizontal: 12 }}>
        <Text style={{ color: t.text, fontSize: 15 }} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>
          {item.folder} · {formatDate(item.modified)}
        </Text>
      </View>
      {selecting ? (
        <Text style={{ fontSize: 20, color: selected ? t.primary : t.muted }}>
          {selected ? '☑' : '☐'}
        </Text>
      ) : (
        <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }}>
          {formatBytes(item.size)}
        </Text>
      )}
    </Pressable>
  );
}

/** Paged, sortable, searchable list of files with long-press multi-select and delete. */
export function FileList({ query }: { query: FileQuery }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { dataVersion } = useStorage();
  const { deleteItems } = useDelete();
  const [sortBy, setSortBy] = useState<SortBy>(query.sortBy ?? 'size');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<FileItem[]>([]);
  const [total, setTotal] = useState(0);
  const [bytes, setBytes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const loadingMore = useRef(false);
  const requestId = useRef(0);

  const queryKey = JSON.stringify(query);

  const load = useCallback(
    async (offset: number, limit = PAGE) => {
      const id = ++requestId.current;
      const res = await Storage.queryFiles({
        ...query,
        sortBy,
        search: search.trim() || undefined,
        limit,
        offset,
      });
      if (id !== requestId.current) {
        return null; // a newer request superseded this one
      }
      setTotal(res.total);
      setBytes(res.bytes);
      setItems(prev => (offset === 0 ? res.files : [...prev, ...res.files]));
      return res.files;
    },
    // queryKey stands in for `query`, which is a fresh object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryKey, sortBy, search],
  );

  useEffect(() => {
    setLoading(true);
    setSelected(new Set());
    load(0)
      .catch(e => Alert.alert('Could not load files', String(e?.message ?? e)))
      .finally(() => setLoading(false));
  }, [load, dataVersion]);

  const onEnd = () => {
    if (loadingMore.current || items.length >= total) {
      return;
    }
    loadingMore.current = true;
    load(items.length)
      .catch(() => {})
      .finally(() => {
        loadingMore.current = false;
      });
  };

  const toggle = (path: string) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });

  const [selectingAll, setSelectingAll] = useState(false);
  const selectAll = async () => {
    if (selectingAll) {
      return;
    }
    setSelectingAll(true);
    try {
      // Everything matching the current search, not just the pages loaded so far.
      const all = await load(0, Math.max(total, items.length, PAGE));
      if (all) {
        setSelected(new Set(all.map(f => f.path)));
      }
    } catch (e) {
      Alert.alert('Could not select all files', String((e as Error)?.message ?? e));
    } finally {
      setSelectingAll(false);
    }
  };

  const selecting = selected.size > 0;
  const selectedBytes = items.filter(i => selected.has(i.path)).reduce((s, i) => s + i.size, 0);

  const askDelete = () =>
    confirmDelete({
      title: `Delete ${plural(selected.size, 'file')}?`,
      message: `This frees ${formatBytes(selectedBytes)} and cannot be undone.`,
      onConfirm: () => {
        deleteItems([...selected]);
      },
    });

  const open = (item: FileItem) =>
    Storage.openFile(item.path).catch(e =>
      Alert.alert('Cannot open file', String(e?.message ?? e)),
    );

  return (
    <View style={{ flex: 1 }}>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search by file name"
        placeholderTextColor={t.muted}
        style={[styles.search, { backgroundColor: t.chip, color: t.text }]}
        autoCorrect={false}
      />
      <ChipRow>
        {SORTS.map(s => (
          <Chip key={s.id} label={s.label} active={sortBy === s.id} onPress={() => setSortBy(s.id)} />
        ))}
      </ChipRow>
      <Text style={{ color: t.muted, fontSize: 12, marginHorizontal: 16, marginVertical: 8 }}>
        {plural(total, 'file')} · {formatBytes(bytes)} · long-press to select
      </Text>
      {loading && items.length === 0 ? (
        <Empty text="Loading…" busy />
      ) : (
        <FlatList
          data={items}
          keyExtractor={i => i.path}
          onEndReached={onEnd}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={<Empty text="No files here." />}
          contentContainerStyle={{ paddingBottom: selecting ? 140 + insets.bottom : 24 + insets.bottom }}
          renderItem={({ item }) => (
            <FileRow
              item={item}
              selecting={selecting}
              selected={selected.has(item.path)}
              onPress={() => (selecting ? toggle(item.path) : open(item))}
              onLongPress={() => toggle(item.path)}
            />
          )}
        />
      )}
      {selecting ? (
        <SelectionBar
          count={selected.size}
          bytes={selectedBytes}
          allSelected={selectingAll || (total > 0 && selected.size >= total)}
          onSelectAll={selectAll}
          onClear={() => setSelected(new Set())}
          onDelete={askDelete}
          insetBottom
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  thumb: { width: 48, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbImg: { width: 48, height: 48 },
  search: { marginHorizontal: 16, marginBottom: 8, borderRadius: 12, paddingHorizontal: 14, height: 44 },
});
