import React from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { time } from '../utils/format';
import type { Project } from '../types';
import { work } from '../services/video/device';

export const c = {
  bg: '#0e0d14', surface: '#171521', raised: '#201b2d', border: '#2e293c',
  text: '#f6f2fc', muted: '#a8a0b8', accent: '#c9adff', ink: '#201335', green: '#9ee2bc', warn: '#ffd29c',
};
export const Icon = ({ name, size = 23, color = c.accent }: { name: string; size?: number; color?: string }) =>
  <MaterialIcon name={name} size={size} color={color} />;

export function Page({ children, scroll = true }: { children: React.ReactNode; scroll?: boolean }) {
  return <SafeAreaView edges={['top', 'left', 'right']} style={s.safe}>
    {scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>{children}</ScrollView> : children}
  </SafeAreaView>;
}
export function Header({ title, back, action }: { title: string; back?: () => void; action?: React.ReactNode }) {
  return <View style={s.header}>
    {back && <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={back} style={s.square}><Icon name="arrow-left" color={c.text}/></Pressable>}
    <Text numberOfLines={1} style={[s.headerText, { flex: 1 }]}>{title}</Text>{action}
  </View>;
}
export function Button({ label, icon, onPress, variant = 'primary', busy, disabled, style }: {
  label: string; icon?: string; onPress: () => void; variant?: 'primary' | 'outline';
  busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const primary = variant === 'primary';
  return <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={onPress} style={({ pressed }) => [
    s.button, primary ? s.primary : s.outline, (pressed || disabled || busy) && { opacity: 0.68 }, style,
  ]}>
    {busy ? <ActivityIndicator color={primary ? c.ink : c.accent} /> : icon && <Icon name={icon} size={19} color={primary ? c.ink : c.accent} />}
    <Text style={[s.buttonText, { color: primary ? c.ink : c.text }]}>{label}</Text>
  </Pressable>;
}
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={s.section}><Text style={s.sectionTitle}>{title}</Text>{children}</View>;
}
export function Choices<T extends string | number>({ values, selected, onSelect, label = String }: {
  values: readonly T[]; selected: T; onSelect: (item: T) => void; label?: (item: T) => string;
}) {
  return <View style={s.choices}>{values.map(value => {
    const active = value === selected;
    return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: active }}
      onPress={() => onSelect(value)} style={[s.choice, active && s.chosen]}>
      <Text style={[s.choiceText, active && { color: c.accent }]}>{label(value)}</Text>
    </Pressable>;
  })}</View>;
}
export function ProjectRow({ project, onPress }: { project: Project; onPress: () => void }) {
  const date = new Date(project.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const ready = project.status === 'ready';
  return <Pressable style={s.project} onPress={onPress} accessibilityRole="button">
    <View style={s.thumb}><Icon name="movie-open-outline"/><Image source={{ uri: 'file://' + work(project.id) + '/cover.jpg' }} style={StyleSheet.absoluteFill}/></View>
    <View style={{ flex: 1, gap: 6 }}>
      <Text style={s.title} numberOfLines={1}>{project.name}</Text>
      <Text style={s.small}>{time(project.duration)}  ·  {project.clips.length} shorts  ·  {date}</Text>
    </View>
    <Text style={[s.small, { color: ready ? c.green : project.status === 'processing' ? c.accent : c.warn }]}>
      {ready ? 'Ready' : project.status === 'processing' ? 'Processing' : 'Paused'}
    </Text>
  </Pressable>;
}
export function Empty({ title, detail, icon = 'filmstrip' }: { title: string; detail: string; icon?: string }) {
  return <View style={s.empty}><View style={s.emptyIcon}><Icon name={icon} size={26}/></View>
    <Text style={s.title}>{title}</Text><Text style={[s.body, { textAlign: 'center' }]}>{detail}</Text>
  </View>;
}
export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 19 },
  header: { minHeight: 48, flexDirection: 'row', gap: 11, alignItems: 'center' },
  headerText: { fontSize: 25, fontWeight: '700', color: c.text, letterSpacing: -0.7 },
  square: { width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  h1: { color: c.text, fontSize: 32, lineHeight: 36, fontWeight: '800', letterSpacing: -1.35 },
  title: { color: c.text, fontSize: 16, fontWeight: '700' },
  body: { color: c.muted, fontSize: 14, lineHeight: 21 },
  small: { color: c.muted, fontSize: 12, lineHeight: 16, fontWeight: '500' },
  eyebrow: { color: c.accent, textTransform: 'uppercase', letterSpacing: 1.9, fontSize: 10, fontWeight: '800' },
  button: { minHeight: 48, paddingHorizontal: 16, borderRadius: 13, flexDirection: 'row', gap: 9, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: c.accent },
  outline: { backgroundColor: c.surface, borderColor: c.border, borderWidth: 1 },
  buttonText: { fontSize: 14, fontWeight: '800' },
  section: { gap: 11 },
  sectionTitle: { color: c.text, fontWeight: '700', fontSize: 15 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderRadius: 11, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingVertical: 9, paddingHorizontal: 13 },
  chosen: { borderColor: '#8667b2', backgroundColor: '#2b2140' },
  choiceText: { color: c.muted, fontSize: 13, fontWeight: '700' },
  panel: { borderColor: c.border, borderWidth: 1, backgroundColor: c.surface, padding: 15, borderRadius: 16, gap: 13 },
  project: { minHeight: 76, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 15, padding: 10, gap: 11, flexDirection: 'row', alignItems: 'center' },
  thumb: { width: 63, height: 49, borderRadius: 9, overflow: 'hidden', backgroundColor: c.raised, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: 23, gap: 9, alignItems: 'center', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 16 },
  emptyIcon: { width: 51, height: 51, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2a203a', marginBottom: 3 },
  input: { minHeight: 45, borderRadius: 11, backgroundColor: '#13111c', borderColor: c.border, borderWidth: 1, color: c.text, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
});
