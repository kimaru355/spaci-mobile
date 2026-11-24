import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Bar, Button, Chip, ChipRow, Empty, Header, Notice, Screen } from '../components/ui';
import { formatBytes } from '../format';
import { AppInfo, Storage } from '../native/SpaciStorage';
import { useStorage } from '../state/StorageContext';
import { useTheme } from '../theme';

type Sort = 'total' | 'appBytes' | 'dataBytes' | 'cacheBytes' | 'label';

const SORTS: { id: Sort; label: string }[] = [
  { id: 'total', label: 'Total' },
  { id: 'appBytes', label: 'App' },
  { id: 'dataBytes', label: 'Data' },
  { id: 'cacheBytes', label: 'Cache' },
  { id: 'label', label: 'Name' },
];

const APP_COLOR = '#2f80ed';
const DATA_COLOR = '#9b51e0';
const CACHE_COLOR = '#f2994a';

export function AppsScreen() {
  const t = useTheme();
  const { usageAccess, dataVersion } = useStorage();
  const [apps, setApps] = useState<AppInfo[] | null>(null);
  const [sort, setSort] = useState<Sort>('total');
  const [showSystem, setShowSystem] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(() => {
    Storage.getInstalledApps().then(setApps, e =>
      Alert.alert('Could not list apps', String(e?.message ?? e)),
    );
  }, []);

  // Reload when permissions change (usageAccess flips after the user returns from settings).
  useEffect(() => {
    setApps(null);
    load();
  }, [load, usageAccess, dataVersion]);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = (apps ?? []).filter(
      a =>
        (showSystem || !a.system) &&
        (!q || a.label.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q)),
    );
    const key = sort === 'total' ? 'totalBytes' : sort;
    return rows.sort((a, b) =>
      key === 'label' ? a.label.localeCompare(b.label) : (b[key] as number) - (a[key] as number),
    );
  }, [apps, sort, showSystem, search]);

  const max = list.reduce((m, a) => Math.max(m, a.totalBytes), 0);
  const totalAll = list.reduce((s, a) => s + a.totalBytes, 0);

  const actions = (a: AppInfo) =>
    Alert.alert(a.label, a.packageName, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear cache / data',
        onPress: () => Storage.openAppSettings(a.packageName).catch(() => {}),
      },
      {
        text: a.system ? 'App info' : 'Uninstall',
        style: a.system ? 'default' : 'destructive',
        onPress: () =>
          (a.system
            ? Storage.openAppSettings(a.packageName)
            : Storage.uninstallApp(a.packageName)
          ).catch(() => {}),
      },
    ]);

  return (
    <Screen>
      <Header
        title="Apps"
        subtitle={apps ? `${list.length} apps · ${formatBytes(totalAll)} total` : 'Loading…'}
      />
      {!usageAccess ? (
        <View>
          <Notice>
            Android needs "Usage access" to share app, data and cache sizes. Without it only the
            installer size is shown, which is much smaller than what apps really use.
          </Notice>
          <View style={{ marginHorizontal: 16, marginBottom: 12 }}>
            <Button
              label="Allow usage access"
              onPress={() => Storage.openUsageAccessSettings().catch(() => {})}
            />
          </View>
        </View>
      ) : null}
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search apps"
        placeholderTextColor={t.muted}
        autoCorrect={false}
        style={{
          backgroundColor: t.chip,
          color: t.text,
          marginHorizontal: 16,
          marginBottom: 8,
          borderRadius: 12,
          paddingHorizontal: 14,
          height: 44,
        }}
      />
      <ChipRow>
        {SORTS.map(s => (
          <Chip key={s.id} label={s.label} active={sort === s.id} onPress={() => setSort(s.id)} />
        ))}
      </ChipRow>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 6 }}>
        <Text style={{ color: t.muted, flex: 1, fontSize: 13 }}>Show system apps</Text>
        <Switch value={showSystem} onValueChange={setShowSystem} />
      </View>
      {apps === null ? (
        <Empty text="Measuring apps…" busy />
      ) : (
        <FlatList
          data={list}
          keyExtractor={a => a.packageName}
          ListEmptyComponent={<Empty text="No apps match." />}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <Pressable onPress={() => actions(item)} style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    backgroundColor: t.chip,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 12,
                  }}>
                  <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>
                    {item.label.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
                    <Text style={{ color: t.text, fontSize: 16, flex: 1 }} numberOfLines={1}>
                      {item.label}
                    </Text>
                    <Text style={{ color: t.text, fontWeight: '700' }}>{formatBytes(item.totalBytes)}</Text>
                  </View>
                  <View style={{ marginVertical: 5 }}>
                    <Bar
                      height={6}
                      total={max}
                      segments={[
                        { value: item.appBytes, color: APP_COLOR },
                        { value: item.dataBytes, color: DATA_COLOR },
                        { value: item.cacheBytes, color: CACHE_COLOR },
                      ]}
                    />
                  </View>
                  <Text style={{ color: t.muted, fontSize: 12 }}>
                    {item.detailed
                      ? `App ${formatBytes(item.appBytes)} · Data ${formatBytes(item.dataBytes)} · Cache ${formatBytes(item.cacheBytes)}`
                      : `Installer ${formatBytes(item.appBytes)} (data size unavailable)`}
                  </Text>
                </View>
              </View>
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}
