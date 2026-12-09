import { testLabel } from '@/ui/testLabel';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { comparePacks } from '@/domain/compare';
import { formatUnitAmount, parseMoney } from '@/domain/money';
import { isInvalidNumberText, parseDecimal } from '@/domain/numbers';
import type { TaxBasis, UnitCode } from '@/domain/types';
import { useHousehold } from '@/state/store';
import { Button, Card, Choice, DecisionPrompt, Field, Header, Screen } from '@/ui/kit';
import { useColors } from '@/ui/theme';

interface Side {
  price: string;
  size: string;
  packs: string;
  unit: UnitCode;
  basis: TaxBasis;
  rate: '8' | '10' | 'none';
}

const empty = (): Side => ({ price: '', size: '', packs: '1', unit: 'g', basis: 'included', rate: '8' });

export default function CompareScreen() {
  const { db, t, logCompare, logDecision, ensureProduct } = useHousehold();
  const colors = useColors();
  const [left, setLeft] = useState<Side>(empty);
  const [right, setRight] = useState<Side>(empty);
  const [itemName, setItemName] = useState('');
  const [result, setResult] = useState<ReturnType<typeof comparePacks> | null>(null);
  if (!db) return <Screen><Text style={{ color: colors.muted }}>{t('loading')}</Text></Screen>;

  const run = () => {
    const currency = db.settings.currency;
    if (isInvalidNumberText(left.size) || isInvalidNumberText(right.size)) {
      setResult({ ok: false, reason: 'invalid' });
      return;
    }
    const compared = comparePacks(toDraft(left, currency), toDraft(right, currency));
    setResult(compared);
    if (compared.ok) logCompare();
  };

  return (
    <Screen>
      <Header title={t('tabCompare')} />
      <Text style={[styles.intro, { color: colors.muted }]}>{t('compareIntro')}</Text>
      <PackForm title={t('packA')} idPrefix="pack-a" value={left} onChange={setLeft} t={t} />
      <PackForm title={t('packB')} idPrefix="pack-b" value={right} onChange={setRight} t={t} />
      <Button testID="compare-button" label={t('compareAction')} onPress={run} />
      {result ? <CompareResult result={result} currency={db.settings.currency} t={t} /> : null}
      {result?.ok ? (
        <>
          <Field label={t('addItemPlaceholder')} value={itemName} onChangeText={setItemName} />
          <DecisionPrompt
            question={t('decisionQuestion')}
            pack={t('decisionPack')}
            store={t('decisionStore')}
            skip={t('decisionSkip')}
            no={t('decisionNo')}
            thanks={t('decisionThanks')}
            onAnswer={(action) => {
              const productLineId = ensureProduct(itemName);
              const chosen = result.cheaper === 'right' ? right : left;
              const priceMinor = parseMoney(chosen.price, db.settings.currency);
              if (!productLineId || !itemName.trim() || priceMinor == null) return;
              logDecision({
                action,
                itemId: productLineId,
                priceMinor,
                source: 'compare',
              });
            }}
          />
        </>
      ) : null}
    </Screen>
  );

}

function PackForm({
  title,
  idPrefix,
  value,
  onChange,
  t,
}: {
  title: string;
  idPrefix: string;
  value: Side;
  onChange: (side: Side) => void;
  t: (key: 'priceLabel' | 'sizeLabel' | 'numberInvalid' | 'unitLabel' | 'taxBasisLabel' | 'taxRateLabel' | 'packCountLabel' | 'unitG' | 'unitMl' | 'unitPc' | 'taxIncluded' | 'taxExcluded' | 'taxUnknown' | 'rate8' | 'rate10' | 'rateNone', vars?: Record<string, string | number>) => string;
}) {
  const colors = useColors();
  return (
    <Card>
      <Text style={[styles.pack, { color: colors.ink }]}>{title}</Text>
      <Field testID={`${idPrefix}-price`} label={t('priceLabel')} value={value.price} onChangeText={(price) => onChange({ ...value, price })} keyboard="decimal-pad" />
      <Field testID={`${idPrefix}-size`} label={t('sizeLabel')} value={value.size} onChangeText={(size) => onChange({ ...value, size })} keyboard="decimal-pad" error={isInvalidNumberText(value.size) ? t('numberInvalid') : null} />
      <Field label={t('packCountLabel')} value={value.packs} onChangeText={(packs) => onChange({ ...value, packs })} keyboard="number-pad" />
      <Choice
        label={t('unitLabel')}
        value={value.unit}
        onChange={(unit) => onChange({ ...value, unit: unit as UnitCode })}
        options={[
          { id: 'g', label: t('unitG') },
          { id: 'ml', label: t('unitMl') },
          { id: 'pc', label: t('unitPc') },
        ]}
      />
      <Choice
        label={t('taxBasisLabel')}
        value={value.basis}
        onChange={(basis) => onChange({ ...value, basis: basis as TaxBasis })}
        options={[
          { id: 'included', label: t('taxIncluded') },
          { id: 'excluded', label: t('taxExcluded') },
          { id: 'unknown', label: t('taxUnknown') },
        ]}
      />
      {value.basis === 'excluded' ? (
        <Choice
          label={t('taxRateLabel')}
          value={value.rate}
          onChange={(rate) => onChange({ ...value, rate: rate as Side['rate'] })}
          options={[
            { id: '8', label: t('rate8') },
            { id: '10', label: t('rate10') },
            { id: 'none', label: t('rateNone') },
          ]}
        />
      ) : null}
    </Card>
  );
}

function CompareResult({
  result,
  currency,
  t,
}: {
  result: ReturnType<typeof comparePacks>;
  currency: Parameters<typeof formatUnitAmount>[1];
  t: (key: 'refusedMismatch' | 'refusedTax' | 'refusedSize' | 'refusedInvalid' | 'cheaperLeft' | 'cheaperRight' | 'tieResult' | 'packA' | 'packB' | 'per100g' | 'per100ml' | 'perPiece' | 'estimatedNote', vars?: Record<string, string | number>) => string;
}) {
  const colors = useColors();
  if (!result.ok) {
    const reason =
      result.reason === 'mismatched_unit'
        ? t('refusedMismatch')
        : result.reason === 'unconverted_tax'
          ? t('refusedTax')
          : result.reason === 'missing_size'
            ? t('refusedSize')
            : t('refusedInvalid');
    return <Card><Text style={{ color: colors.chili, fontWeight: '700' }}>{reason}</Text></Card>;
  }
  const headline = result.cheaper === 'left' ? t('cheaperLeft') : result.cheaper === 'right' ? t('cheaperRight') : t('tieResult');
  const template = result.basisLabel === '100g' ? 'per100g' : result.basisLabel === '100ml' ? 'per100ml' : 'perPiece';
  return (
    <Card>
      <Text testID={`compare-cheaper-${result.cheaper}`} accessibilityLabel={testLabel(`compare-cheaper-${result.cheaper}`)} style={[styles.headline, { color: colors.green }]}>{headline}</Text>
      <Text style={[styles.unit, { color: colors.ink }]}>
        {t('packA')} {t(template, { price: formatUnitAmount(result.left, currency) })}
      </Text>
      <Text style={[styles.unit, { color: colors.ink }]}>
        {t('packB')} {t(template, { price: formatUnitAmount(result.right, currency) })}
      </Text>
      {result.leftEstimated || result.rightEstimated ? <Text style={{ color: colors.amber }}>{t('estimatedNote')}</Text> : null}
    </Card>
  );
}

function toDraft(side: Side, currency: Parameters<typeof parseMoney>[1]) {
  return {
    priceMinor: parseMoney(side.price, currency),
    basis: side.basis,
    rate: side.basis === 'excluded' && side.rate !== 'none' ? (side.rate === '8' ? 0.08 : 0.1) : null,
    sizeAmount: parseDecimal(side.size),
    unit: side.unit,
    packCount: Number(side.packs) || 1,
  };
}

const styles = StyleSheet.create({
  intro: { lineHeight: 20 },
  pack: { fontSize: 18, fontWeight: '800' },
  headline: { fontSize: 22, fontWeight: '800' },
  unit: { fontSize: 18, fontVariant: ['tabular-nums'] },
});
