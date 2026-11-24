import React from 'react';
import { ActivityIndicator, Modal, Text, View } from 'react-native';
import { useTheme } from '../theme';
import { Bar, Button } from './ui';

export type ModalButton = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
};

/** Blocking dialog with an optional progress bar. */
export function ProgressModal({
  visible,
  title,
  progress,
  lines,
  children,
  buttons,
  onRequestClose,
}: {
  visible: boolean;
  title: string;
  /** 0..1, null for spinner (unknown amount of work), undefined for no bar. */
  progress?: number | null;
  lines: string[];
  children?: React.ReactNode;
  buttons: ModalButton[];
  onRequestClose?: () => void;
}) {
  const t = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.55)',
          justifyContent: 'center',
          padding: 24,
        }}>
        <View style={{ backgroundColor: t.card, borderRadius: 20, padding: 20 }}>
          <Text style={{ color: t.text, fontSize: 20, fontWeight: '700', marginBottom: 14 }}>{title}</Text>
          {progress === undefined ? null : progress === null ? (
            <ActivityIndicator color={t.primary} style={{ marginVertical: 8 }} />
          ) : (
            <>
              <Bar height={12} total={1} segments={[{ value: progress, color: t.primary }]} />
              <Text style={{ color: t.text, fontWeight: '700', marginTop: 6 }}>
                {Math.round(progress * 100)}%
              </Text>
            </>
          )}
          {lines.map((l, i) => (
            <Text
              key={i}
              numberOfLines={i === lines.length - 1 && lines.length > 2 ? 1 : 3}
              style={{ color: i === 0 ? t.text : t.muted, fontSize: i === 0 ? 14 : 12, marginTop: 6 }}>
              {l}
            </Text>
          ))}
          {children}
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 18 }}>
            {buttons.map((b, i) => (
              <Button
                key={b.label}
                label={b.label}
                kind={b.kind ?? 'secondary'}
                disabled={b.disabled}
                onPress={b.onPress}
                style={{ marginLeft: i === 0 ? 0 : 8 }}
              />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
