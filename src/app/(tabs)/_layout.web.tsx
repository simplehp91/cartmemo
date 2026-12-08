import { Tabs, TabList, TabSlot, TabTrigger } from 'expo-router/ui';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHousehold } from '@/state/store';
import { useColors } from '@/ui/theme';

export default function WebTabs() {
  const { t } = useHousehold();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const tabs = [
    ['index', '/', t('tabLists')],
    ['compare', '/compare', t('tabCompare')],
    ['summary', '/summary', t('tabSummary')],
    ['settings', '/settings', t('tabSettings')],
  ] as const;
  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      <TabList style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.line, paddingBottom: insets.bottom + 10 }]}>
        {tabs.map(([name, href, label]) => {
          const testID = name === 'index' ? 'tab-lists' : `tab-${name}`;
          return (
            <TabTrigger key={name} name={name} href={href} asChild>
              <Pressable style={styles.tab} testID={testID} accessibilityLabel={testID}>
                <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
              </Pressable>
            </TabTrigger>
          );
        })}
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: 1,
    paddingTop: 8,
  },
  tab: { paddingHorizontal: 12, paddingVertical: 8 },
  label: { fontSize: 14, fontWeight: '700' },
});
