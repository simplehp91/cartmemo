import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, Text, TextInput, useWindowDimensions } from 'react-native';
import { SAMPLE_RECEIPT_TEXT } from '@/ocr/engine';
import { useHousehold } from '@/state/store';
import { Button, Header, Screen } from '@/ui/kit';
import { useColors } from '@/ui/theme';

export default function AdminReceiptScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const receiptId = Array.isArray(params.id) ? params.id[0] : params.id;
  const { db, t, ready, applyOcrText, markDraftReady, markNeedsRetake } = useHousehold();
  const colors = useColors();
  const window = useWindowDimensions();
  const receipt = db?.receipts.find((row) => row.id === receiptId);
  const [text, setText] = useState(receipt?.rawText ?? '');
  if (!ready || !db || !receipt) return null;
  return (
    <Screen>
      <Header title={t('adminTitle')} back />
      {receipt.imageUri ? <Image source={{ uri: receipt.imageUri }} resizeMode="contain" accessibilityLabel={t('receiptPhoto')} style={[styles.image, { height: Math.round(window.height * 0.6), backgroundColor: colors.line }]} /> : null}
      <Text style={{ color: colors.muted, lineHeight: 20 }}>{t('adminIntro')}</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        placeholder={t('pasteOcr')}
        placeholderTextColor={colors.muted}
        style={[styles.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]}
      />
      <Button label={t('parseDraft')} onPress={() => applyOcrText(receipt.id, text)} />
      <Button
        testID="sample-ocr"
        label={t('sampleOcr')}
        tone="quiet"
        onPress={() => {
          setText(SAMPLE_RECEIPT_TEXT);
          applyOcrText(receipt.id, SAMPLE_RECEIPT_TEXT);
        }}
      />
      <Text style={{ color: colors.ink }}>{receipt.lines.length}</Text>
      <Button testID="mark-ready" label={t('markReady')} onPress={() => markDraftReady(receipt.id)} />
      <Button label={t('markRetake')} tone="danger" onPress={() => markNeedsRetake(receipt.id)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', borderRadius: 16 },
  input: { minHeight: 180, borderWidth: 1, borderRadius: 16, padding: 12, textAlignVertical: 'top', fontSize: 15 },
});
