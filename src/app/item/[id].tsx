import { testLabel } from '@/ui/testLabel';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDate } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { priceBadgeKeys, lastObservationPerBranch } from '@/domain/prices';
import { findShrinkflation } from '@/domain/shrinkflation';
import { formatPackSize } from '@/domain/units';
import type { MessageKey } from '@/i18n/messages';
import { useHousehold } from '@/state/store';
import { Card, DecisionPrompt, Field, Header, Meta, Screen } from '@/ui/kit';
import { ManualPriceForm } from '@/ui/ManualPriceForm';
import { useColors } from '@/ui/theme';

const BADGE_KEY: Record<string, MessageKey> = {
  purchased: 'badgePurchased',
  discount: 'badgeDiscount',
  estimate: 'badgeEstimate',
  not_compared: 'badgeNotCompared',
  promo: 'badgePromo',
};

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const itemId = Array.isArray(id) ? id[0] : id;
  const { db, t, locale, ready, renameItem, logDecision } = useHousehold();
  const colors = useColors();
  const [name, setName] = useState<string | null>(null);
  if (!ready || !db || !itemId) return null;
  const item = db.items.find((row) => row.id === itemId && row.deletedAt == null);
  if (!item) return <Screen><Header title={t('priceByBranch')} back testID="price-screen" /></Screen>;

  const prices = item.productLineId ? lastObservationPerBranch(db.observations, item.productLineId) : [];
  const hits = item.productLineId
    ? db.branches
        .map((branch) => ({ branch, hit: findShrinkflation(db.observations, item.productLineId as string, branch.id) }))
        .filter((row) => row.hit)
    : [];
  const shownName = name ?? item.name;
  const latest = prices[0];

  return (
    <Screen>
      <Header title={t('priceByBranch')} back testID="price-screen" />
      <Field
        label={item.name}
        value={shownName}
        onChangeText={setName}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('save')}
        style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
        onPress={() => {
          if (name && name !== item.name) renameItem(item.id, name);
        }}
      >
        <Text style={{ color: colors.green, fontWeight: '700' }}>{t('save')}</Text>
      </Pressable>
      {hits.map(({ branch }) => (
        <Card key={branch.id}>
          <Text testID="shrink-card" accessibilityLabel={testLabel('shrink-card')} style={[styles.shrink, { color: colors.chili }]}>{t('shrinkTitle')}</Text>
          <Text style={{ color: colors.ink, lineHeight: 22 }}>{t('shrinkBody', { branch: branch.name })}</Text>
        </Card>
      ))}
      {prices.length === 0 ? <Text style={{ color: colors.muted }}>{t('noPriceYet')}</Text> : null}
      {prices.map((obs) => {
        const branch = db.branches.find((row) => row.id === obs.branchId);
        const size = formatPackSize(obs.sizeAmount, obs.sizeUnit, obs.packCount, t('piecesWord'));
        return (
          <Card key={obs.branchId}>
            <Text style={[styles.branch, { color: colors.ink }]}>{branch?.name ?? t('branchLabel')}</Text>
            <Text style={[styles.price, { color: colors.ink }]}>
              {obs.pricePostDiscountMinor != null ? formatMoney(obs.pricePostDiscountMinor, obs.currency) : '—'}
            </Text>
            <Text style={{ color: colors.muted }}>
              {formatDate(obs.observedOn, locale)}
              {size ? ` · ${size}` : ''}
            </Text>
            <View style={styles.badges}>
              {priceBadgeKeys(obs).map((badge) => (
                <Meta key={badge} tone={badge === 'promo' || badge === 'not_compared' ? 'amber' : badge === 'estimate' ? 'amber' : 'green'}>
                  {t(BADGE_KEY[badge])}
                </Meta>
              ))}
            </View>
          </Card>
        );
      })}
      {latest?.pricePostDiscountMinor != null && item.productLineId ? (
        <DecisionPrompt
          question={t('decisionQuestion')}
          pack={t('decisionPack')}
          store={t('decisionStore')}
          skip={t('decisionSkip')}
          no={t('decisionNo')}
          thanks={t('decisionThanks')}
          onAnswer={(action) =>
            logDecision({
              action,
              itemId: item.productLineId as string,
              priceMinor: latest.pricePostDiscountMinor as number,
              source: 'price',
            })
          }
        />
      ) : null}
      <Text style={{ color: colors.muted, lineHeight: 20 }}>{t('manualHint')}</Text>
      <ManualPriceForm productLineId={item.productLineId} name={item.name} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  shrink: { fontSize: 18, fontWeight: '800' },
  branch: { fontSize: 16, fontWeight: '700' },
  price: { fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
