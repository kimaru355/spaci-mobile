import React from 'react';
import { FlatList, Text, View } from 'react-native';
import { BreakdownItem } from '../components/BreakdownRows';
import { SelectionBar, useSelection } from '../components/Selection';
import { Bar, Button, Card, Empty, Header, Notice, Screen, SectionTitle } from '../components/ui';
import { useDeleteSelected } from '../components/useDeleteSelected';
import { formatBytes, formatCount, plural } from '../format';
import { useStorage } from '../state/StorageContext';
import { useUpdate } from '../state/UpdateContext';
import { useTheme } from '../theme';
import { CURRENT_VERSION } from '../update';
import { useBreakdown } from './useBreakdown';

const FILES_COLOR = '#2f80ed';
const ANDROID_COLOR = '#9b51e0';
const OTHER_COLOR = '#f2994a';

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
      <View
        style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color, marginRight: 8 }}
      />
      <Text style={{ color: t.text, flex: 1, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }}>{formatBytes(value)}</Text>
    </View>
  );
}

function UpdateBanner() {
  const t = useTheme();
  const { info, install } = useUpdate();
  if (!info) {
    return null;
  }
  return (
    <Card style={{ borderColor: t.primary }}>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>
        Update available: Spaci {info.version}
      </Text>
      {info.notes.slice(0, 3).map((n, i) => (
        <Text key={i} style={{ color: t.muted, fontSize: 13, marginTop: 4 }}>
          • {n}
        </Text>
      ))}
      <View style={{ marginTop: 12 }}>
        <Button label={`Update now (${formatBytes(info.size)})`} onPress={install} />
      </View>
    </Card>
  );
}

function UpdateFooter() {
  const t = useTheme();
  const { status, check, error } = useUpdate();
  const text =
    status === 'checking'
      ? 'Checking for updates…'
      : status === 'uptodate'
        ? 'You have the latest version'
        : status === 'error'
          ? `Could not check for updates${error ? `: ${error}` : ''}`
          : status === 'available'
            ? 'A new version is available above'
            : '';
  return (
    <View style={{ alignItems: 'center', margin: 16 }}>
      <Text style={{ color: t.muted, fontSize: 12, textAlign: 'center' }}>{text}</Text>
      <Button
        label="Check for updates"
        kind="secondary"
        disabled={status === 'checking'}
        onPress={check}
        style={{ marginTop: 8, paddingVertical: 8 }}
      />
      <Text style={{ color: t.muted, fontSize: 12, marginTop: 8 }}>Spaci v{CURRENT_VERSION}</Text>
    </View>
  );
}

export function StorageScreen() {
  const t = useTheme();
  const { device, scanning, progress, hasScanned, rescan, error } = useStorage();
  const { data } = useBreakdown(null);
  const selection = useSelection();
  const sel = useDeleteSelected(
    data?.children ?? [],
    selection,
    r => !(r.isDir && r.name === 'Android'),
  );

  const androidRow = data?.children.find(c => c.name === 'Android' && c.isDir);
  const androidBytes = androidRow && !androidRow.notScanned ? androidRow.bytes : 0;
  const filesBytes = data ? data.totalBytes - androidBytes : 0;
  const otherBytes = device ? Math.max(0, device.used - filesBytes - androidBytes) : 0;
  const max = data?.children.reduce((m, c) => Math.max(m, c.bytes), 0) ?? 0;

  const header = (
    <View>
      <Header
        title="Spaci"
        subtitle="Why is my storage full?"
        right={
          <Button
            label="Rescan"
            kind="secondary"
            disabled={scanning !== 'none'}
            onPress={rescan}
            style={{ paddingVertical: 8 }}
          />
        }
      />
      <UpdateBanner />
      {device ? (
        <Card>
          <Text style={{ color: t.text, fontSize: 28, fontWeight: '800' }}>
            {formatBytes(device.used)}{' '}
            <Text style={{ fontSize: 15, color: t.muted, fontWeight: '400' }}>
              used of {formatBytes(device.total)}
            </Text>
          </Text>
          <View style={{ marginVertical: 12 }}>
            <Bar
              height={14}
              total={device.total}
              segments={[
                { value: filesBytes, color: FILES_COLOR },
                { value: androidBytes, color: ANDROID_COLOR },
                { value: otherBytes, color: OTHER_COLOR },
              ]}
            />
          </View>
          {hasScanned ? (
            <>
              <Legend color={FILES_COLOR} label="Your files & folders" value={filesBytes} />
              {androidBytes > 0 ? (
                <Legend color={ANDROID_COLOR} label="Android folder (scanned)" value={androidBytes} />
              ) : null}
              <Legend color={OTHER_COLOR} label="Apps, system & hidden data" value={otherBytes} />
            </>
          ) : null}
          <Text style={{ color: t.muted, fontSize: 13, marginTop: 10 }}>
            {formatBytes(device.free)} free
          </Text>
        </Card>
      ) : null}

      {scanning !== 'none' ? (
        <Card>
          <Text style={{ color: t.text, fontWeight: '600' }}>
            {scanning === 'android' ? 'Scanning Android folder…' : 'Scanning your storage…'}
          </Text>
          <Text style={{ color: t.muted, marginTop: 4 }}>
            {formatCount(progress.files)} files · {formatBytes(progress.bytes)}
          </Text>
          <Text style={{ color: t.muted, fontSize: 11, marginTop: 4 }} numberOfLines={1}>
            {progress.path}
          </Text>
        </Card>
      ) : null}

      {error ? <Notice>Scan problem: {error}</Notice> : null}

      {hasScanned && device && otherBytes > device.total * 0.1 ? (
        <Notice>
          {formatBytes(otherBytes)} is used by things the file scan can't show: installed apps,
          Android itself and app-private data. Open the Apps tab to see which apps are biggest.
        </Notice>
      ) : null}

      <SectionTitle>Folders · long-press to select</SectionTitle>
    </View>
  );

  return (
    <Screen>
      <FlatList
        data={data?.children ?? []}
        keyExtractor={r => r.path}
        extraData={selection.selected}
        ListHeaderComponent={header}
        ListEmptyComponent={
          hasScanned ? (
            <Empty text="No files found." />
          ) : (
            <Empty text="Scanning… this takes a few seconds." busy />
          )
        }
        ListFooterComponent={
          <View>
            <Text style={{ color: t.muted, fontSize: 12, textAlign: 'center', marginTop: 16 }}>
              {data ? `${plural(data.totalFiles, 'file')} scanned` : ''}
            </Text>
            <UpdateFooter />
          </View>
        }
        renderItem={({ item }) => (
          <BreakdownItem
            row={item}
            max={max}
            selection={selection}
            selectable={!(item.isDir && item.name === 'Android')}
          />
        )}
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
          insetBottom={false}
        />
      ) : null}
    </Screen>
  );
}
