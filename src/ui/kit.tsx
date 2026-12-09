import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors, type Palette } from '@/ui/theme';
import { testLabel } from './testLabel';

export function Screen({
  children,
  footer,
  scroll = true,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.scroll, { flex: 1, paddingBottom: insets.bottom + 24 }]}>{children}</View>
  );
  return (
    <View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {body}
      {footer}
    </View>
  );
}

export function Header({ title, back = false, right, testID }: { title: string; back?: boolean; right?: ReactNode; testID?: string }) {
  const colors = useColors();
  return (
    <View style={styles.header}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={testLabel("back")}
          testID="back"
          onPress={() => router.back()}
          hitSlop={10}
          style={styles.back}
        >
          <Text style={[styles.backLabel, { color: colors.green }]}>←</Text>
        </Pressable>
      ) : (
        <View style={styles.back} />
      )}
      <Text testID={testID} accessibilityLabel={testLabel(testID)} style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.headerRight}>{right}</View>
    </View>
  );
}

export function Button({
  label,
  onPress,
  tone = 'primary',
  disabled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'quiet' | 'danger';
  disabled?: boolean;
  /** Stable id for UI tests. Also set as the accessibility label so Android Maestro can see it. */
  testID?: string;
}) {
  const colors = useColors();
  const background = tone === 'primary' ? colors.green : tone === 'danger' ? colors.chiliSoft : colors.card;
  const textColor = tone === 'primary' ? colors.greenInk : tone === 'danger' ? colors.chili : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={testLabel(testID)}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, borderColor: colors.line, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
      ]}
    >
      <Text style={[styles.buttonLabel, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboard = 'default',
  testID,
}: {
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboard?: TextInputProps['keyboardType'];
  testID?: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      {label ? <Text style={[styles.fieldLabel, { color: colors.muted }]}>{label}</Text> : null}
      <TextInput
        testID={testID}
        accessibilityLabel={testLabel(testID)}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={keyboard}
        style={[styles.input, { color: colors.ink, backgroundColor: colors.card, borderColor: colors.line }]}
      />
    </View>
  );
}

export function Choice({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string; testID?: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.choices}>
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            testID={option.testID}
            accessibilityLabel={testLabel(option.testID)}
            onPress={() => onChange(option.id)}
            style={[
              styles.choice,
              {
                backgroundColor: selected ? colors.green : colors.card,
                borderColor: selected ? colors.green : colors.line,
              },
            ]}
          >
            <Text style={{ color: selected ? colors.greenInk : colors.ink, fontWeight: '600' }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>{children}</View>;
}

export function Meta({ children, tone = 'muted' }: { children: string; tone?: 'muted' | 'chili' | 'green' | 'amber' }) {
  const colors = useColors();
  const color = tone === 'chili' ? colors.chili : tone === 'green' ? colors.green : tone === 'amber' ? colors.amber : colors.muted;
  const background = tone === 'chili' ? colors.chiliSoft : tone === 'green' ? colors.greenSoft : tone === 'amber' ? colors.amberSoft : 'transparent';
  return (
    <Text style={[styles.meta, { color, backgroundColor: background }]}>{children}</Text>
  );
}

export function Snackbar({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  const colors = useColors();
  return (
    <View style={[styles.snack, { backgroundColor: colors.ink }]}>
      <Text style={[styles.snackText, { color: colors.bg }]}>{text}</Text>
      <Pressable testID="undo-action" accessibilityLabel={testLabel("undo-action")} onPress={onAction} hitSlop={8}>
        <Text style={[styles.snackAction, { color: colors.green }]}>{action}</Text>
      </Pressable>
    </View>
  );
}

export function DecisionPrompt({
  question,
  pack,
  store,
  skip,
  no,
  thanks,
  onAnswer,
}: {
  question: string;
  pack: string;
  store: string;
  skip: string;
  no: string;
  thanks: string;
  onAnswer: (action: 'switch_pack' | 'switch_store' | 'skip') => void;
}) {
  const [answered, setAnswered] = useState(false);
  const colors = useColors();
  if (answered) return <Text style={{ color: colors.muted }}>{thanks}</Text>;
  return (
    <Card>
      <Text style={[styles.decision, { color: colors.ink }]}>{question}</Text>
      <View style={styles.choices}>
        {(
          [
            ['switch_pack', pack],
            ['switch_store', store],
            ['skip', skip],
          ] as const
        ).map(([action, label]) => (
          <Pressable
            key={action}
            onPress={() => {
              setAnswered(true);
              onAnswer(action);
            }}
            style={[styles.choice, { borderColor: colors.line, backgroundColor: colors.bg }]}
          >
            <Text style={{ color: colors.ink }}>{label}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setAnswered(true)} style={[styles.choice, { borderColor: colors.line }]}>
          <Text style={{ color: colors.muted }}>{no}</Text>
        </Pressable>
      </View>
    </Card>
  );
}

export function usePalette(): Palette {
  return useColors();
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 8 },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  backLabel: { fontSize: 22, fontWeight: '600' },
  title: { flex: 1, fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  headerRight: { minWidth: 36, alignItems: 'flex-end' },
  button: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonLabel: { fontSize: 16, fontWeight: '700' },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 8 },
  meta: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, fontWeight: '700' },
  snack: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  snackText: { flex: 1, fontSize: 15 },
  snackAction: { fontSize: 15, fontWeight: '800' },
  decision: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
});
