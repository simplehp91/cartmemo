import { NativeTabs } from 'expo-router/native-tabs';
import { useHousehold } from '@/state/store';
import { useColors } from '@/ui/theme';
import { testLabel } from '@/ui/testLabel';

export default function TabsLayout() {
  const { t } = useHousehold();
  const colors = useColors();
  return (
    <NativeTabs tintColor={colors.green} disableTransparentOnScrollEdge>
      <NativeTabs.Trigger name="index" testID="tab-lists" accessibilityLabel={testLabel('tab-lists')}>
        <NativeTabs.Trigger.Label>{t('tabLists')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet" md="list" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="compare" testID="tab-compare" accessibilityLabel={testLabel('tab-compare')}>
        <NativeTabs.Trigger.Label>{t('tabCompare')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="arrow.left.arrow.right" md="compare_arrows" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="summary" testID="tab-summary" accessibilityLabel={testLabel('tab-summary')}>
        <NativeTabs.Trigger.Label>{t('tabSummary')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.bar" md="monitoring" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings" testID="tab-settings" accessibilityLabel={testLabel('tab-settings')}>
        <NativeTabs.Trigger.Label>{t('tabSettings')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
