import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export const KINKO_RED = '#d01c1c';

type ButtonProps = { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean; busy?: boolean };

export function Button({ label, onPress, secondary = false, disabled = false, busy = false }: ButtonProps) {
  const off = disabled || busy;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={[secondary ? styles.secondary : styles.primary, off && styles.disabled]}>
      {busy ? <ActivityIndicator color={secondary ? KINKO_RED : '#fff'} /> : <Text style={secondary ? styles.secondaryText : styles.primaryText}>{label}</Text>}
    </TouchableOpacity>
  );
}

/** Asks on the screen before doing it (Alert does nothing on the web). */
export function ConfirmButton({ question, confirm, onConfirm, ...button }: Omit<ButtonProps, 'onPress'> & { question: string; confirm: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button {...button} onPress={() => setAsking(true)} />;
  return (
    <View style={styles.question}>
      <Text accessibilityRole="alert" style={styles.questionText}>
        {question}
      </Text>
      <Button
        label={confirm}
        disabled={button.busy}
        onPress={() => {
          setAsking(false);
          onConfirm();
        }}
      />
      <Button label="Go back" secondary onPress={() => setAsking(false)} />
    </View>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={styles.check}>
      <View style={[styles.box, checked && styles.boxChecked]}>{checked ? <Text style={styles.tick}>✓</Text> : null}</View>
      <Text style={styles.checkLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, mono && styles.mono]} selectable>
        {value}
      </Text>
    </View>
  );
}

export function Message({ kind, children }: { kind: 'done' | 'error'; children: string }) {
  return (
    <Text accessibilityRole="alert" style={[styles.message, kind === 'done' ? styles.done : styles.error]}>
      {children}
    </Text>
  );
}

/** What to show while there is nothing to show yet, or when loading failed. */
export function LoadState({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (error === null) return <ActivityIndicator accessibilityLabel="Loading" color={KINKO_RED} style={styles.loading} />;
  return (
    <View style={styles.failed}>
      <Message kind="error">{error}</Message>
      <Button label="Try again" secondary onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  primary: { backgroundColor: KINKO_RED, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center', alignSelf: 'stretch' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  secondary: { borderWidth: 1, borderColor: KINKO_RED, borderRadius: 12, paddingVertical: 13, paddingHorizontal: 16, alignItems: 'center', alignSelf: 'stretch' },
  secondaryText: { color: KINKO_RED, fontSize: 16, fontWeight: '600', textAlign: 'center' },
  disabled: { opacity: 0.5 },
  question: { gap: 10, borderRadius: 12, padding: 14, backgroundColor: '#f3f4f6' },
  questionText: { fontSize: 15, fontWeight: '600' },
  check: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 6 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: '#9ca3af', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  boxChecked: { borderColor: KINKO_RED, backgroundColor: KINKO_RED },
  tick: { color: '#fff', fontSize: 14, fontWeight: '700', lineHeight: 18 },
  checkLabel: { flex: 1, fontSize: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  // Both sides keep their half: on a phone (not on the web) a long label would squeeze the amount to nothing.
  rowLabel: { flex: 1, color: '#6b7280', fontSize: 13 },
  rowValue: { flex: 1, textAlign: 'right', fontSize: 13, fontWeight: '600' },
  mono: { fontFamily: 'monospace', fontWeight: '400', fontSize: 11 },
  message: { padding: 10, borderRadius: 10, fontSize: 14 },
  done: { backgroundColor: '#dcfce7', color: '#166534' },
  error: { backgroundColor: '#FFF5F5', color: KINKO_RED },
  loading: { marginVertical: 40 },
  failed: { gap: 12, marginVertical: 20 },
});
