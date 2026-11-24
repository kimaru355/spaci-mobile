import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatBytes } from '../format';
import { useTheme } from '../theme';
import { Button } from './ui';

export type SelectionState = {
  selected: Set<string>;
  selecting: boolean;
  toggle(path: string): void;
  clear(): void;
};

export function useSelection(): SelectionState {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = useCallback((path: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);
  const clear = useCallback(() => setSelected(new Set()), []);
  return { selected, selecting: selected.size > 0, toggle, clear };
}

/** Bottom bar shown while items are selected. Set `insetBottom` on screens without a tab bar. */
export function SelectionBar({
  count,
  bytes,
  onClear,
  onDelete,
  insetBottom,
}: {
  count: number;
  bytes: number;
  onClear: () => void;
  onDelete: () => void;
  insetBottom: boolean;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: t.card,
          borderColor: t.border,
          paddingBottom: 12 + (insetBottom ? insets.bottom : 0),
        },
      ]}>
      <Text style={{ color: t.text, flex: 1, fontWeight: '600' }}>
        {count} selected · {formatBytes(bytes)}
      </Text>
      <Button label="Clear" kind="secondary" onPress={onClear} style={{ marginRight: 8 }} />
      <Button label="Delete" kind="danger" onPress={onDelete} />
    </View>
  );
}

/** Standard "this cannot be undone" confirmation. */
export function confirmDelete(opts: {
  title: string;
  message: string;
  onConfirm: () => void;
}) {
  Alert.alert(opts.title, opts.message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: opts.onConfirm },
  ]);
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
