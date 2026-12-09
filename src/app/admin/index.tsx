import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { hoursBetween } from '@/domain/dates';
import { pilotConfig } from '@/pilot/config';
import { useHousehold } from '@/state/store';
import { Card, Header, Meta, Screen } from '@/ui/kit';
import { useColors } from '@/ui/theme';
import { testLabel } from '@/ui/testLabel';

export default function AdminQueueScreen() {
  const { db, t, ready } = useHousehold();
  const colors = useColors();
  if (!ready || !db) return null;
  const queue = db.receipts
    .filter((receipt) => receipt.deletedAt == null && receipt.status === 'processing')
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  return (
    <Screen>
      <Header title={t('adminTitle')} back />
      <Text style={{ color: colors.muted, lineHeight: 22 }}>{t('adminIntro')}</Text>
      {queue.length === 0 ? <Text style={{ color: colors.muted }}>{t('queueEmpty')}</Text> : null}
      {queue.map((receipt) => {
        const minutes = Math.max(0, Math.round(hoursBetween(receipt.submittedAt, new Date().toISOString()) * 60));
        const overdue = hoursBetween(receipt.submittedAt, new Date().toISOString()) > pilotConfig.processorSlaHours;
        return (
          <Pressable
            key={receipt.id}
            testID="receipt-queue-item"
            accessibilityLabel={testLabel("receipt-queue-item")}
            onPress={() => router.push({ pathname: '/admin/[id]', params: { id: receipt.id } })}
          >
            <Card>
              <Text style={[styles.name, { color: colors.ink }]}>{t('waitMinutes', { count: minutes })}</Text>
              {overdue ? <Meta tone="chili">{t('overdue')}</Meta> : <Meta>{t('status_processing')}</Meta>}
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 18, fontWeight: '700' },
});
