import React from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';

export const COLORS = {
  green: '#0B7A55', greenDark: '#075C40', orange: '#E67E22',
  ink: '#12261C', muted: '#5A6B62', bg: '#F2F7F4', card: '#FFFFFF',
  line: '#D8E4DC', red: '#C0392B', amber: '#B7791F', blue: '#1D6FB8',
};

export function BigButton(props: {
  title: string; onPress: () => void; color?: string;
  disabled?: boolean; outline?: boolean; small?: boolean;
}) {
  const color = props.color || COLORS.green;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      style={({ pressed }) => [
        styles.btn,
        props.small && styles.btnSmall,
        props.outline
          ? { backgroundColor: '#fff', borderColor: color, borderWidth: 2 }
          : { backgroundColor: color },
        (pressed || props.disabled) && { opacity: 0.55 },
      ]}
    >
      <Text style={[styles.btnText, props.outline && { color }]}>{props.title}</Text>
    </Pressable>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Field(props: {
  label: string; value: string; onChangeText: (v: string) => void;
  placeholder?: string; keyboardType?: any; secureTextEntry?: boolean;
  autoCapitalize?: any;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        style={styles.input}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor="#9DB3A7"
        keyboardType={props.keyboardType}
        secureTextEntry={props.secureTextEntry}
        autoCapitalize={props.autoCapitalize || 'none'}
        autoCorrect={false}
      />
    </View>
  );
}

export function Badge({ text, color }: { text: string; color?: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: color || COLORS.green }]}>
      <Text style={styles.badgeText}>{text}</Text>
    </View>
  );
}

export function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, color ? { color } : null]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function Loading({ text }: { text?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={COLORS.green} />
      {!!text && <Text style={styles.muted}>{text}</Text>}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <View style={styles.center}>
      <Text style={[styles.muted, { textAlign: 'center', fontSize: 16 }]}>{text}</Text>
    </View>
  );
}

export function ErrorText({ text }: { text?: string }) {
  if (!text) return null;
  return <Text style={styles.error}>{text}</Text>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingBottom: 32 },
  title: { fontSize: 24, fontWeight: '800', color: COLORS.ink, marginBottom: 4 },
  subtitle: { fontSize: 15, color: COLORS.muted, marginBottom: 16 },
  card: {
    backgroundColor: COLORS.card, borderRadius: 14, padding: 16,
    marginBottom: 12, borderWidth: 1, borderColor: COLORS.line,
  },
  btn: {
    minHeight: 56, borderRadius: 14, alignItems: 'center',
    justifyContent: 'center', paddingHorizontal: 18, marginVertical: 6,
  },
  btnSmall: { minHeight: 48, paddingHorizontal: 14 },
  btnText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '700', color: COLORS.ink, marginBottom: 6 },
  input: {
    minHeight: 54, borderWidth: 1.5, borderColor: COLORS.line,
    borderRadius: 12, paddingHorizontal: 14, fontSize: 17,
    backgroundColor: '#fff', color: COLORS.ink,
  },
  badge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  badgeText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  statValue: { fontSize: 22, fontWeight: '800', color: COLORS.ink },
  statLabel: { fontSize: 13, color: COLORS.muted, textAlign: 'center', marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  muted: { color: COLORS.muted, fontSize: 14 },
  error: { color: COLORS.red, fontSize: 15, fontWeight: '600', marginVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  big: { fontSize: 19, fontWeight: '800', color: COLORS.ink },
  mono: { fontFamily: 'monospace', fontWeight: '700' },
  cameraBox: { height: 320, backgroundColor: '#0E2A1F', overflow: 'hidden' },
  frame: {
    position: 'absolute', left: '8%', right: '8%', top: '28%', height: '44%',
    borderWidth: 3, borderColor: '#7BE3B0', borderRadius: 16,
  },
});
