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
import { useHousehold } from '@/state/store';
import { useColors, type Palette } from '@/ui/theme';
import { MAX_CONTENT_WIDTH, useKeyboardVisible, useLayout } from './layout';
import { testLabel } from './testLabel';

export function Screen({
  children,
  footer,
  overlay,
  scroll = true,
}: {
  children: ReactNode;
  /** Pinned below the scroll area. Hidden while the keyboard is open so it never covers or squeezes inputs. */
  footer?: ReactNode;
  /** Floats above the content (undo bar). Always shown. */
  overlay?: ReactNode;
  scroll?: boolean;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const keyboardVisible = useKeyboardVisible();
  const column = {
    width: '100%' as const,
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center' as const,
    paddingLeft: Math.max(layout.gutter, insets.left),
    paddingRight: Math.max(layout.gutter, insets.right),
  };
  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.scroll, column, { paddingBottom: insets.bottom + 120 }]}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.scroll, column, { flex: 1, paddingBottom: insets.bottom + 24 }]}>{children}</View>
  );
  return (
    <View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {body}
      {footer && !keyboardVisible ? (
        <View style={[column, { paddingBottom: Math.max(insets.bottom, 12), paddingTop: 8 }]}>{footer}</View>
      ) : null}
      {overlay}
    </View>
  );
}

export function Header({ title, back = false, right, testID }: { title: string; back?: boolean; right?: ReactNode; testID?: string }) {
  const colors = useColors();
  const { t } = useHousehold();
  return (
    <View style={styles.header}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={testLabel("back") ?? t('back')}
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
      <Text testID={testID} accessibilityLabel={testLabel(testID)} accessibilityRole="header" style={[styles.title, back && styles.titleSub, { color: colors.ink }]} numberOfLines={2} maxFontSizeMultiplier={1.3} adjustsFontSizeToFit minimumFontScale={0.7}>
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
  error,
  onBlur,
}: {
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboard?: TextInputProps['keyboardType'];
  testID?: string;
  /** Shown under the field, in red, when the text could not be understood. */
  error?: string | null;
  onBlur?: () => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      {label ? <Text style={[styles.fieldLabel, { color: colors.muted }]}>{label}</Text> : null}
      <TextInput
        testID={testID}
        accessibilityLabel={testLabel(testID) ?? label ?? placeholder}
        onBlur={onBlur}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={keyboard}
        style={[styles.input, { color: colors.ink, backgroundColor: colors.card, borderColor: error ? colors.chili : colors.line }]}
      />
      {error ? <Text style={[styles.fieldError, { color: colors.chili }]}>{error}</Text> : null}
    </View>
  );
}

export function Choice({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: string; label: string; testID?: string }[];
  value: string;
  onChange: (id: string) => void;
  /** Names the group ("Unit", "Tax", "Store") for sighted and screen-reader users. */
  label?: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {label ? <Text style={[styles.fieldLabel, { color: colors.muted }]}>{label}</Text> : null}
    <View style={styles.choices}>
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            testID={option.testID}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={testLabel(option.testID) ?? option.label}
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
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>{children}</View>;
}

export function Meta({ children, tone = 'muted', testID }: { children: string; tone?: 'muted' | 'chili' | 'green' | 'amber'; testID?: string }) {
  const colors = useColors();
  const color = tone === 'chili' ? colors.chili : tone === 'green' ? colors.green : tone === 'amber' ? colors.amber : colors.muted;
  const background = tone === 'chili' ? colors.chiliSoft : tone === 'green' ? colors.greenSoft : tone === 'amber' ? colors.amberSoft : 'transparent';
  return (
    <Text testID={testID} accessibilityLabel={testLabel(testID)} maxFontSizeMultiplier={1.4} style={[styles.meta, { color, backgroundColor: background }]}>{children}</Text>
  );
}

export function Snackbar({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.snackWrap, { bottom: Math.max(insets.bottom, 12) + 12, paddingLeft: Math.max(16, insets.left), paddingRight: Math.max(16, insets.right) }]}>
      <View style={[styles.snack, { backgroundColor: colors.ink }]}>
        <Text style={[styles.snackText, { color: colors.bg }]}>{text}</Text>
        <Pressable testID="undo-action" onPress={onAction} accessibilityRole="button" accessibilityLabel={testLabel("undo-action") ?? action} hitSlop={8} style={styles.snackHit}>
          <Text style={[styles.snackAction, { color: colors.green }]}>{action}</Text>
        </Pressable>
      </View>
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
  back: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  backLabel: { fontSize: 22, fontWeight: '600' },
  titleSub: { fontSize: 24 },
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
  fieldError: { fontSize: 13 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 8 },
  meta: { overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, fontWeight: '700' },
  snackWrap: { position: 'absolute', left: 0, right: 0, bottom: 24, alignItems: 'center', paddingHorizontal: 16 },
  snackHit: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  snack: {
    width: '100%',
    maxWidth: 560,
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
