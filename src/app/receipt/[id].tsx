import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatDate, hoursBetween, parseDateInput } from '@/domain/dates';
import { isInvalidNumberText, parseDecimal } from '@/domain/numbers';
import { parseMoney } from '@/domain/money';
import { priorityLines } from '@/domain/review';
import { pilotConfig } from '@/pilot/config';
import type { ReceiptLine, TaxBasis, UnitCode } from '@/domain/types';
import { useHousehold } from '@/state/store';
import { Button, Card, Choice, Field, Header, Meta, Screen } from '@/ui/kit';
import { ManualPriceForm } from '@/ui/ManualPriceForm';
import { useColors } from '@/ui/theme';

export default function ReviewScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const receiptId = Array.isArray(params.id) ? params.id[0] : params.id;
  const { db, t, locale, ready, setReceiptMeta, confirmReceipt, markNeedsRetake } = useHousehold();
  const colors = useColors();
  const [startedAt] = useState(() => new Date().toISOString());
  const [notice, setNotice] = useState<string | null>(null);
  const [dateDraft, setDateDraft] = useState<string | null>(null);
  if (!ready || !db || !receiptId) return null;
  const receipt = db.receipts.find((row) => row.id === receiptId && row.deletedAt == null);
  if (!receipt) return <Screen><Header title={t('reviewTitle')} back /></Screen>;
  const branches = db.branches.filter((branch) => branch.deletedAt == null);
  // Every line that can be saved is shown: nothing is saved that the user did not get to see.
  const { shown } = priorityLines(receipt.lines, Math.max(receipt.lines.length, pilotConfig.maxReviewLines));

  return (
    <Screen
      footer={
        receipt.status === 'draft_ready' ? (
          <View>
            <Button
              testID="save-receipt"
              label={t('saveSelected')}
              onPress={() => {
                const result = confirmReceipt(receipt.id, startedAt);
                if (result.error === 'need_branch') setNotice(t('needBranch'));
                else setNotice(t('savedCount', { count: result.saved }));
              }}
            />
          </View>
        ) : undefined
      }
    >
      <Header title={t('reviewTitle')} back />
      <Meta testID={`receipt-status-${receipt.status}`} tone={receipt.status === 'needs_retake' ? 'chili' : 'green'}>{t(`status_${receipt.status}` as 'status_processing')}</Meta>
      {receipt.status === 'processing' ? <Text style={{ color: colors.ink, lineHeight: 22 }}>{t('processingBody')}</Text> : null}
      {receipt.status === 'needs_retake' ? (
        <>
          <Text style={{ color: colors.ink, lineHeight: 22 }}>{t('manualHint')}</Text>
          <ManualPriceForm productLineId={null} name="" receiptId={receipt.id} />
        </>
      ) : null}
      {receipt.status === 'draft_ready' || receipt.status === 'confirmed' ? (
        <>
          <Choice
            label={t('storeLabel')}
            value={receipt.branchId ?? ''}
            onChange={(branchId) => setReceiptMeta(receipt.id, { branchId: branchId || null })}
            options={[{ id: '', label: t('noBranch'), testID: 'branch-none' }, ...branches.map((branch) => ({ id: branch.id, label: branch.name, testID: `branch-${branch.id}` }))]}
          />
          <Field
            label={t('dateLabel')}
            value={dateDraft ?? (receipt.purchaseDate ? formatDate(receipt.purchaseDate, locale) : '')}
            onChangeText={(text) => {
              setDateDraft(text);
              const parsed = parseDateInput(text, locale);
              if (text.trim() === '') setReceiptMeta(receipt.id, { purchaseDate: null });
              else if (parsed) setReceiptMeta(receipt.id, { purchaseDate: parsed });
            }}
            onBlur={() => {
              if (dateDraft == null || dateDraft.trim() === '' || parseDateInput(dateDraft, locale)) setDateDraft(null);
            }}
            error={dateDraft && dateDraft.trim() && !parseDateInput(dateDraft, locale) ? t('dateInvalid', { example: formatDate('2026-12-07', locale) }) : null}
            placeholder={formatDate('2026-12-07', locale)}
          />
          {shown.map((line) => (
            <LineCard key={line.id} receiptId={receipt.id} line={line} locked={receipt.status !== 'draft_ready'} />
          ))}
          <Button label={t('retake')} tone="danger" onPress={() => markNeedsRetake(receipt.id)} />
        </>
      ) : null}
      {notice ? <Text style={{ color: colors.green, fontWeight: '700' }}>{notice}</Text> : null}
      {hoursBetween(receipt.submittedAt, new Date().toISOString()) > pilotConfig.processorSlaHours && receipt.status === 'processing' ? (
        <Meta tone="chili">{t('overdue')}</Meta>
      ) : null}
    </Screen>
  );
}

function LineCard({ receiptId, line, locked }: { receiptId: string; line: ReceiptLine; locked: boolean }) {
  const { db, t, updateLine, resolveLine } = useHousehold();
  const colors = useColors();
  const suggestion = db?.productLines.find((product) => product.id === line.suggestionProductLineId);
  const [query, setQuery] = useState('');
  const [sizeText, setSizeText] = useState(line.sizeAmount == null ? '' : String(line.sizeAmount));
  const products = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (db?.productLines ?? [])
      .filter((product) => product.deletedAt == null && product.id !== suggestion?.id)
      .filter((product) => !needle || product.name.toLowerCase().includes(needle))
      .slice(0, 8);
  }, [db?.productLines, query, suggestion?.id]);
  if (!db) return null;
  const priceText = line.pricePostDiscountMinor == null ? '' : String(line.pricePostDiscountMinor);
  return (
    <Card>
      <Text style={[styles.name, { color: colors.ink }]}>{line.normalizedName || line.rawName}</Text>
      <Text style={{ color: colors.muted }}>{line.rawName}</Text>
      {line.uncertain ? <Meta tone="amber">{t('uncertainHint')}</Meta> : null}
      {!locked && line.uncertain ? (
        <View style={styles.actions}>
          {suggestion ? (
            <Button
              testID={`match-suggestion-${line.id}`}
              label={`${t('matchItem')}: ${suggestion.name} ★`}
              onPress={() => resolveLine(receiptId, line.id, 'match', suggestion.id)}
            />
          ) : null}
          <Field label={t('matchItem')} value={query} onChangeText={setQuery} />
          {products.map((product) => (
            <Button key={product.id} label={`${t('matchItem')}: ${product.name}`} tone="quiet" onPress={() => resolveLine(receiptId, line.id, 'match', product.id)} />
          ))}
          <Button label={t('createItem')} onPress={() => resolveLine(receiptId, line.id, 'create')} />
          <Button label={t('skipLine')} tone="danger" onPress={() => resolveLine(receiptId, line.id, 'skip')} />
        </View>
      ) : null}
      {!locked && !line.uncertain ? (
        <Button
          label={line.include ? t('includeLine') : t('skipLine')}
          tone={line.include ? 'primary' : 'quiet'}
          onPress={() => updateLine(receiptId, line.id, { include: !line.include })}
        />
      ) : null}
      {!locked ? (
        <>
          <Field
            label={t('priceLabel')}
            value={priceText}
            onChangeText={(value) => updateLine(receiptId, line.id, { pricePostDiscountMinor: parseMoney(value, db.settings.currency) })}
            keyboard="decimal-pad"
          />
          <Field
            label={t('sizeLabel')}
            value={sizeText}
            onChangeText={(value) => {
              setSizeText(value); // keep what was typed ("0.", "1,5"); only the parsed number is stored
              const amount = parseDecimal(value);
              updateLine(receiptId, line.id, { sizeAmount: amount != null && amount > 0 ? amount : null });
            }}
            error={isInvalidNumberText(sizeText) ? t('numberInvalid') : null}
            keyboard="decimal-pad"
          />
          <Field
            label={t('packCountLabel')}
            value={String(line.packCount)}
            onChangeText={(value) => updateLine(receiptId, line.id, { packCount: Number(value) || 1 })}
            keyboard="number-pad"
          />
          <Choice
            label={t('unitLabel')}
            value={line.sizeUnit ?? ''}
            onChange={(unit) => updateLine(receiptId, line.id, { sizeUnit: (unit || null) as UnitCode | null })}
            options={[
              { id: '', label: t('unitNone') },
              { id: 'g', label: t('unitG') },
              { id: 'ml', label: t('unitMl') },
              { id: 'pc', label: t('unitPc') },
            ]}
          />
          <Choice
            label={t('taxBasisLabel')}
            value={line.taxBasis}
            onChange={(basis) => updateLine(receiptId, line.id, { taxBasis: basis as TaxBasis })}
            options={[
              { id: 'included', label: t('taxIncluded') },
              { id: 'excluded', label: t('taxExcluded') },
              { id: 'unknown', label: t('taxUnknown') },
            ]}
          />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 18, fontWeight: '700' },
  actions: { gap: 8 },
});
