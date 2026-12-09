import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, StyleSheet, Text } from 'react-native';
import { captureWarnings } from '@/domain/capture';
import { parseMoney } from '@/domain/money';
import { hashImage } from '@/data/imageHash';
import { useHousehold } from '@/state/store';
import { Button, Card, Choice, Field, Header, Meta, Screen } from '@/ui/kit';
import { useColors } from '@/ui/theme';

export default function CaptureScreen() {
  const { db, t, submitReceipt } = useHousehold();
  const colors = useColors();
  const [uri, setUri] = useState<string | null>(null);
  const [imageSource, setImageSource] = useState<'camera' | 'library'>('camera');
  const [width, setWidth] = useState<number | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [branchId, setBranchId] = useState<string>('');
  const [date, setDate] = useState('');
  const [total, setTotal] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  if (!db) return null;
  const branches = db.branches.filter((branch) => branch.deletedAt == null);
  const warnings = uri
    ? captureWarnings(
        { width, fileSize },
        { hasBranch: branchId.length > 0, hasDate: date.trim().length > 0, hasTotal: total.trim().length > 0 },
      )
    : [];

  const pick = async (source: 'camera' | 'library') => {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return;
    }
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.7, allowsEditing: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.7, allowsEditing: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setImageSource(source);
    setUri(asset.uri);
    setWidth(asset.width ?? null);
    setFileSize(asset.fileSize ?? null);
    setMessage(null);
  };

  return (
    <Screen>
      <Header title={t('captureTitle')} back />
      <Text style={{ color: colors.muted, lineHeight: 20 }}>{t('cropHint')}</Text>
      <Button testID="take-photo" label={t('takePhoto')} onPress={() => void pick('camera')} />
      <Button testID="pick-photo" label={t('pickPhoto')} tone="quiet" onPress={() => void pick('library')} />
      {uri ? <Image source={{ uri }} style={styles.preview} /> : null}
      <Choice
        value={branchId}
        onChange={setBranchId}
        options={[{ id: '', label: t('noBranch') }, ...branches.map((branch) => ({ id: branch.id, label: branch.name }))]}
      />
      <Field label={t('dateLabel')} value={date} onChangeText={setDate} placeholder="2026-12-07" />
      <Field label={t('totalLabel')} value={total} onChangeText={setTotal} keyboard="decimal-pad" />
      {warnings.map((warning) => (
        <Meta key={warning} tone="amber">
          {warning === 'blurry' ? t('warnBlurry') : warning === 'missing_store' ? t('warnStore') : warning === 'missing_date' ? t('warnDate') : t('warnTotal')}
        </Meta>
      ))}
      {message ? <Text style={{ color: colors.chili }}>{message}</Text> : null}
      <Button
        label={t('submitReceipt')}
        disabled={!uri}
        onPress={() => {
          if (!uri) return;
          void (async () => {
            const imageHash = await hashImage(uri);
            if (!imageHash) {
              setMessage(t('receiptHashFailed'));
              return;
            }
            const outcome = submitReceipt({
              imageHash,
              imageUri: uri,
              source: imageSource,
              branchId: branchId || null,
              purchaseDate: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
              totalMinor: parseMoney(total, db.settings.currency),
              warnings,
            });
            if (outcome.kind === 'unverified') {
              setMessage(t('receiptHashFailed'));
              return;
            }
            if (outcome.kind === 'duplicate') {
              setMessage(t('duplicateReceipt'));
              return;
            }
            if (router.canGoBack()) router.back();
            else router.replace('/');
          })();
        }}
      />
      <Card>
        <Text style={{ color: colors.muted }}>{t('processingBody')}</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { width: '100%', height: 220, borderRadius: 16, backgroundColor: '#ddd' },
});
