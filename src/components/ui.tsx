import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

export function Screen({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>{children}</View>
  );
}

export function Header({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={12} style={styles.back}>
          <Text style={{ color: t.primary, fontSize: 26 }}>‹</Text>
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: t.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: t.card, borderColor: t.border }, style]}>
      {children}
    </View>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.primary : kind === 'danger' ? t.danger : t.chip;
  const fg = kind === 'secondary' ? t.text : kind === 'danger' ? '#fff' : t.onPrimary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}>
      <Text style={{ color: fg, fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, { backgroundColor: active ? t.primary : t.chip }]}>
      <Text style={{ color: active ? t.onPrimary : t.text, fontSize: 13, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}
      // flexShrink 0: otherwise the column parent squashes the row's height and clips the labels.
      style={{ flexGrow: 0, flexShrink: 0 }}>
      {children}
    </ScrollView>
  );
}

export type Segment = { value: number; color: string };

/** Horizontal bar. Pass several segments for a stacked bar; `total` is the full width. */
export function Bar({
  segments,
  total,
  height = 10,
}: {
  segments: Segment[];
  total: number;
  height?: number;
}) {
  const t = useTheme();
  return (
    <View style={[styles.track, { height, backgroundColor: t.track, borderRadius: height / 2 }]}>
      {segments.map((s, i) => {
        const pct = total > 0 ? Math.max(0, Math.min(100, (s.value / total) * 100)) : 0;
        return <View key={i} style={{ width: `${pct}%`, backgroundColor: s.color }} />;
      })}
    </View>
  );
}

export function Empty({ text, busy }: { text: string; busy?: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.empty}>
      {busy ? <ActivityIndicator color={t.primary} style={{ marginBottom: 12 }} /> : null}
      <Text style={{ color: t.muted, textAlign: 'center', fontSize: 15 }}>{text}</Text>
    </View>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[styles.notice, { backgroundColor: t.warnBg }]}>
      <Text style={{ color: t.text, fontSize: 13, lineHeight: 18 }}>{children}</Text>
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={[styles.section, { color: t.muted }]}>{children.toUpperCase()}</Text>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  back: { marginRight: 8, paddingRight: 4 },
  title: { fontSize: 24, fontWeight: '700' },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 16, marginHorizontal: 16, marginBottom: 12 },
  button: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center' },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    marginRight: 8,
    minHeight: 36,
    flexShrink: 0,
    justifyContent: 'center',
  },
  chipRow: { paddingHorizontal: 16, paddingVertical: 4, alignItems: 'center' },
  track: { flexDirection: 'row', overflow: 'hidden' },
  empty: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  notice: { borderRadius: 12, padding: 12, marginHorizontal: 16, marginBottom: 12 },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, marginHorizontal: 16, marginTop: 8, marginBottom: 8 },
});
