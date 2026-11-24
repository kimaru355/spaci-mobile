import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CATEGORIES } from '../categories';
import { Empty, Header, Screen } from '../components/ui';
import { formatBytes, plural } from '../format';
import { CategoryId, CategoryTotal, Storage } from '../native/SpaciStorage';
import { useNav } from '../nav';
import { useStorage } from '../state/StorageContext';
import { useTheme } from '../theme';

function Tile({
  emoji,
  label,
  detail,
  color,
  onPress,
}: {
  emoji: string;
  label: string;
  detail: string;
  color: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: '48%',
        backgroundColor: t.card,
        borderRadius: 16,
        padding: 14,
        marginBottom: 12,
        borderLeftWidth: 4,
        borderLeftColor: color,
      }}>
      <Text style={{ fontSize: 26 }}>{emoji}</Text>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, marginTop: 6 }}>{label}</Text>
      <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>{detail}</Text>
    </Pressable>
  );
}

export function FilesScreen() {
  const nav = useNav();
  const { dataVersion, hasScanned } = useStorage();
  const [totals, setTotals] = useState<Record<string, CategoryTotal>>({});

  useEffect(() => {
    if (!hasScanned) {
      return;
    }
    Storage.getCategoryTotals().then(list =>
      setTotals(Object.fromEntries(list.map(c => [c.category, c]))),
    );
  }, [dataVersion, hasScanned]);

  const sum = Object.values(totals).reduce(
    (a, c) => ({ files: a.files + c.files, bytes: a.bytes + c.bytes }),
    { files: 0, bytes: 0 },
  );

  return (
    <Screen>
      <Header title="Filter files" subtitle="Pick a type, then group it to find what's big" />
      {!hasScanned ? (
        <Empty text="Scanning your storage…" busy />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <Tile
              emoji="🗂️"
              label="All files"
              detail={`${formatBytes(sum.bytes)} · ${plural(sum.files, 'file')}`}
              color="#2f6bff"
              onPress={() => nav.push({ name: 'category', category: 'all' })}
            />
            <Tile
              emoji="🧩"
              label="Apps"
              detail="Sorted by storage used"
              color="#f2994a"
              onPress={() => nav.goTab('apps')}
            />
            {CATEGORIES.map(c => {
              const tot = totals[c.id as CategoryId];
              return (
                <Tile
                  key={c.id}
                  emoji={c.emoji}
                  label={c.label}
                  color={c.color}
                  detail={tot ? `${formatBytes(tot.bytes)} · ${plural(tot.files, 'file')}` : '…'}
                  onPress={() => nav.push({ name: 'category', category: c.id })}
                />
              );
            })}
          </View>
        </ScrollView>
      )}
    </Screen>
  );
}
