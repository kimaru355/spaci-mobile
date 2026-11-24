import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { CATEGORY_BY_ID } from '../categories';
import { formatBytes, plural } from '../format';
import { BreakdownRow, Storage } from '../native/SpaciStorage';
import { useNav } from '../nav';
import { useStorage } from '../state/StorageContext';
import { useTheme } from '../theme';
import { SelectionState } from './Selection';
import { Bar, Button } from './ui';

/**
 * One folder/file row with a size bar relative to `max`.
 * Long-press selects; once something is selected, taps toggle selection.
 * Pass `selectable={false}` for rows that must never be deleted (the Android folder).
 */
export function BreakdownItem({
  row,
  max,
  selection,
  selectable = true,
}: {
  row: BreakdownRow;
  max: number;
  selection: SelectionState;
  selectable?: boolean;
}) {
  const t = useTheme();
  const nav = useNav();
  const { scanAndroid, scanning } = useStorage();

  if (row.notScanned) {
    return (
      <View
        style={{
          marginHorizontal: 16,
          marginBottom: 12,
          padding: 16,
          borderRadius: 16,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: t.border,
        }}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>📂 Android</Text>
        <Text style={{ color: t.muted, fontSize: 13, marginVertical: 6, lineHeight: 18 }}>
          This folder holds app data and can be huge, so Spaci skips it until you ask. Scanning can
          take a minute or two.
        </Text>
        <Button
          label={scanning === 'android' ? 'Scanning…' : 'Scan Android folder'}
          disabled={scanning !== 'none'}
          onPress={() => {
            scanAndroid().then(r => {
              if (r && r.restrictedFolders > 0) {
                Alert.alert(
                  'Some folders are locked by Android',
                  `${plural(r.restrictedFolders, 'folder')} (usually Android/data and Android/obb) cannot be read by any app on newer Android versions. Their sizes are included in each app's size on the Apps tab.`,
                );
              }
            });
          }}
        />
      </View>
    );
  }

  const isSelected = selection.selected.has(row.path);
  const color = row.isDir ? t.primary : CATEGORY_BY_ID[row.category ?? 'other'].color;
  const emoji = row.isDir ? '📂' : CATEGORY_BY_ID[row.category ?? 'other'].emoji;

  const open = () => {
    if (row.isDir) {
      nav.push({ name: 'folder', path: row.path });
    } else {
      Storage.openFile(row.path).catch(e => Alert.alert('Cannot open file', String(e?.message ?? e)));
    }
  };

  return (
    <Pressable
      onPress={() => (selection.selecting && selectable ? selection.toggle(row.path) : open())}
      onLongPress={selectable ? () => selection.toggle(row.path) : undefined}
      style={{
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: isSelected ? t.chip : 'transparent',
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: 6 }}>
        {selection.selecting && selectable ? (
          <Text style={{ fontSize: 18, color: isSelected ? t.primary : t.muted, marginRight: 8 }}>
            {isSelected ? '☑' : '☐'}
          </Text>
        ) : null}
        <Text style={{ color: t.text, fontSize: 16, flex: 1 }} numberOfLines={1}>
          {emoji} {row.name}
        </Text>
        <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>{formatBytes(row.bytes)}</Text>
      </View>
      <Bar segments={[{ value: row.bytes, color }]} total={max} height={6} />
      {row.isDir ? (
        <Text style={{ color: t.muted, fontSize: 12, marginTop: 4 }}>{plural(row.files, 'file')}</Text>
      ) : null}
    </Pressable>
  );
}
