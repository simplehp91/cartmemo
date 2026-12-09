import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { householdDisplayName } from '@/data/localeData';
import { findShrinkflation } from '@/domain/shrinkflation';
import { useHousehold } from '@/state/store';
import { Button, Card, Field, Header, Meta, Screen } from '@/ui/kit';
import { useColors } from '@/ui/theme';
import { useState } from 'react';
import { testLabel } from '@/ui/testLabel';

export default function ListsScreen() {
  const { db, t, ready, addList, loadNotice } = useHousehold();
  const colors = useColors();
  const [name, setName] = useState('');
  if (!ready || !db) return <Screen><Text style={{ color: colors.muted }}>{t('loading')}</Text></Screen>;

  const lists = db.lists.filter((list) => list.deletedAt == null);
  const receipts = db.receipts.filter((receipt) => receipt.deletedAt == null);

  return (
    <Screen>
      <Header title="GiỏNhớ" />
      <Text style={[styles.sub, { color: colors.muted }]}>{householdDisplayName(db.settings)}</Text>
      {process.env.EXPO_PUBLIC_DEMO_SEED === '1' ? <Text testID="sample-note" accessibilityLabel={testLabel('sample-note')} style={[styles.note, { color: colors.muted }]}>{t('sampleNote')}</Text> : null}
      {loadNotice ? <Text style={[styles.note, { color: colors.chili }]}>{t('dataRecovered')}</Text> : null}
      {receipts.filter((receipt) => receipt.status === 'processing').map((receipt) => (
        <Pressable
          key={receipt.id}
          testID={`receipt-processing-${receipt.id}`}
          accessibilityLabel={testLabel(`receipt-processing-${receipt.id}`)}
          onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: receipt.id } })}
        >
          <Card><Meta tone="amber">{t('processingBanner')}</Meta></Card>
        </Pressable>
      ))}
      {receipts.filter((receipt) => receipt.status === 'draft_ready').map((receipt) => (
        <Pressable
          key={receipt.id}
          testID={`receipt-draft-${receipt.id}`}
          accessibilityLabel={testLabel(`receipt-draft-${receipt.id}`)}
          onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: receipt.id } })}
        >
          <Card><Meta tone="green">{t('draftBanner')}</Meta></Card>
        </Pressable>
      ))}
      {receipts.filter((receipt) => receipt.status === 'needs_retake').map((receipt) => (
        <Pressable key={receipt.id} onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: receipt.id } })}>
          <Card><Meta tone="chili">{t('retakeBanner')}</Meta></Card>
        </Pressable>
      ))}
      <Field
        value={name}
        onChangeText={setName}
        placeholder={t('addListPlaceholder')}
      />
      <Button
        label={t('add')}
        onPress={() => {
          addList(name);
          setName('');
        }}
      />
      {lists.length === 0 ? <Text style={{ color: colors.muted }}>{t('emptyLists')}</Text> : null}
      {lists.map((list) => {
        const items = db.items.filter((item) => item.listId === list.id && item.deletedAt == null);
        const left = items.filter((item) => !item.checked).length;
        const shrunk = items.some((item) =>
          item.productLineId
            ? db.branches.some((branch) => findShrinkflation(db.observations, item.productLineId as string, branch.id))
            : false,
        );
        return (
          <Pressable
            key={list.id}
            testID={list.id === 'list_week' ? 'open-week-list' : `open-list-${list.id}`}
            accessibilityLabel={testLabel(list.id === 'list_week' ? 'open-week-list' : `open-list-${list.id}`)}
            onPress={() => router.push({ pathname: '/list/[id]', params: { id: list.id } })}
          >
            <Card>
              <Text style={[styles.listName, { color: colors.ink }]}>{list.name}</Text>
              <View style={styles.row}>
                <Text style={{ color: colors.muted }}>{t('uncheckedCount', { count: left })}</Text>
                {shrunk ? <Meta tone="chili" testID={`list-shrink-${list.id}`}>{t('shrinkTitle')}</Meta> : null}
              </View>
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 16, marginTop: -8 },
  note: { fontSize: 13, lineHeight: 18 },
  listName: { fontSize: 20, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
});
