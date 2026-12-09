import { useState } from 'react';
import { jstCalendarDate } from '@/domain/dates';
import { parseMoney } from '@/domain/money';
import { isInvalidNumberText, parseDecimal } from '@/domain/numbers';
import type { TaxBasis, UnitCode } from '@/domain/types';
import { useHousehold } from '@/state/store';
import { Text } from 'react-native';
import { Button, Card, Choice, Field } from '@/ui/kit';
import { useColors } from '@/ui/theme';

export function ManualPriceForm({
  productLineId,
  name,
  receiptId,
}: {
  productLineId: string | null;
  name: string;
  receiptId?: string;
}) {
  const { db, t, addManualPrice } = useHousehold();
  const [price, setPrice] = useState('');
  const [size, setSize] = useState('');
  const [unit, setUnit] = useState<UnitCode>('g');
  const [basis, setBasis] = useState<TaxBasis>('included');
  const [rate, setRate] = useState<'8' | '10' | 'none'>('8');
  const [branchId, setBranchId] = useState(db?.branches.find((branch) => branch.deletedAt == null)?.id ?? '');
  const [saved, setSaved] = useState<'saved' | 'invalid' | null>(null);
  const colors = useColors();
  if (!db) return null;
  const branches = db.branches.filter((branch) => branch.deletedAt == null);

  return (
    <Card>
      <Field label={t('manualTitle')} value={price} onChangeText={setPrice} placeholder={t('priceLabel')} keyboard="decimal-pad" />
      <Field label={t('sizeLabel')} value={size} onChangeText={setSize} keyboard="decimal-pad" error={isInvalidNumberText(size) ? t('numberInvalid') : null} />
      <Choice
        label={t('unitLabel')}
        value={unit}
        onChange={(id) => setUnit(id as UnitCode)}
        options={[
          { id: 'g', label: t('unitG') },
          { id: 'ml', label: t('unitMl') },
          { id: 'pc', label: t('unitPc') },
        ]}
      />
      <Choice
        label={t('taxBasisLabel')}
        value={basis}
        onChange={(id) => setBasis(id as TaxBasis)}
        options={[
          { id: 'included', label: t('taxIncluded') },
          { id: 'excluded', label: t('taxExcluded') },
          { id: 'unknown', label: t('taxUnknown') },
        ]}
      />
      {basis === 'excluded' ? (
        <Choice
          label={t('taxRateLabel')}
          value={rate}
          onChange={(id) => setRate(id as '8' | '10' | 'none')}
          options={[
            { id: '8', label: t('rate8') },
            { id: '10', label: t('rate10') },
            { id: 'none', label: t('rateNone') },
          ]}
        />
      ) : null}
      <Choice
        label={t('storeLabel')}
        value={branchId}
        onChange={setBranchId}
        options={branches.map((branch) => ({ id: branch.id, label: branch.name }))}
      />
      <Button
        label={t('manualSave')}
        onPress={() => {
          const priceMinor = parseMoney(price, db.settings.currency);
          if (priceMinor == null || !branchId || isInvalidNumberText(size)) {
            setSaved('invalid');
            return;
          }
          const sizeAmount = parseDecimal(size);
          addManualPrice({
            productLineId,
            name,
            branchId,
            priceMinor,
            basis,
            rate: basis === 'excluded' && rate !== 'none' ? (rate === '8' ? 0.08 : 0.1) : null,
            sizeAmount: sizeAmount != null && sizeAmount > 0 ? sizeAmount : null,
            sizeUnit: sizeAmount != null && sizeAmount > 0 ? unit : null,
            observedOn: jstCalendarDate(new Date().toISOString()),
            receiptId: receiptId ?? null,
          });
          setSaved('saved');
        }}
      />
      {saved === 'saved' ? <Text style={{ color: colors.green, fontWeight: '700' }}>{t('manualSaved')}</Text> : null}
      {saved === 'invalid' ? <Text style={{ color: colors.chili }}>{t('manualInvalid')}</Text> : null}
    </Card>
  );
}
