import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput } from 'react-native';
import { shareTextFile } from '@/data/shareText';
import { createSyncTransport } from '@/data/syncTransport';
import type { CurrencyCode, LocaleCode } from '@/domain/types';
import { pilotConfig } from '@/pilot/config';
import { useHousehold } from '@/state/store';
import { Button, Card, Choice, Field, Header, Screen } from '@/ui/kit';
import { useColors } from '@/ui/theme';

/** Map a raw sync failure to a localized, human sentence. The raw text stays visible below it as a detail. */
function syncErrorKey(raw: string): 'syncErrNetwork' | 'syncErrAuth' | 'syncErrNoServer' | 'syncErrOther' {
  const text = raw.toLowerCase();
  if (text.includes('no_server')) return 'syncErrNoServer';
  if (text.includes('network') || text.includes('timeout') || text.includes('failed to fetch')) return 'syncErrNetwork';
  if (text.includes('auth') || text.includes('401') || text.includes('403') || text.includes('jwt')) return 'syncErrAuth';
  return 'syncErrOther';
}

export default function SettingsScreen() {
  const household = useHousehold();
  const { db, t, ready } = household;
  const colors = useColors();
  const [chain, setChain] = useState('');
  const [branch, setBranch] = useState('');
  const [invite, setInvite] = useState('');
  const [joinText, setJoinText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  if (!ready || !db) return <Screen><Text style={{ color: colors.muted }}>{t('loading')}</Text></Screen>;
  const transport = createSyncTransport();

  return (
    <Screen>
      <Header title={t('settingsTitle')} testID="settings-title" />
      <Text testID="local-only-warning" style={{ color: colors.muted, lineHeight: 20 }}>{t('localOnlyWarning')}</Text>
      <Text style={[styles.note, { color: colors.muted }]}>{t('differentTitle')}</Text>
      <Text style={[styles.body, { color: colors.ink }]}>{t('differentBody')}</Text>
      <Choice
        value={db.settings.locale}
        onChange={(locale) => household.setLocale(locale as LocaleCode)}
        options={[
          { id: 'ja', label: '日本語' },
          { id: 'vi', label: 'Tiếng Việt' },
          { id: 'en', label: 'English' },
        ]}
      />
      <Text style={{ color: colors.muted }}>{t('currencyNote')}</Text>
      <Field label={t('householdName')} value={db.settings.householdName} placeholder={t('defaultHouseholdName')} onChangeText={household.setHouseholdName} />
      <Field label={t('memberName')} value={db.settings.memberName} placeholder={t('defaultMemberName')} onChangeText={household.setMemberName} />
      <Card>
        <Text style={[styles.note, { color: colors.ink }]}>{t('branchesTitle')}</Text>
        {db.branches.filter((row) => row.deletedAt == null).map((row) => {
          const chainName = db.chains.find((chainRow) => chainRow.id === row.chainId)?.name;
          return <Text key={row.id} style={{ color: colors.ink }}>{chainName} · {row.name}</Text>;
        })}
        <Field label={t('chainName')} value={chain} onChangeText={setChain} />
        <Field label={t('branchName')} value={branch} onChangeText={setBranch} />
        <Button
          label={t('addBranch')}
          onPress={() => {
            household.addBranch(chain, branch);
            setChain('');
            setBranch('');
          }}
        />
      </Card>
      <Card>
        <Text style={[styles.note, { color: colors.ink }]}>{t('inviteTitle')}</Text>
        <Text style={[styles.body, { color: colors.muted }]}>{t('inviteHelp')}</Text>
        <Button
          label={t('shareInvite')}
          onPress={() => {
            void household.inviteText().then((text) => {
              if (!text) {
                setNote(t('inviteNeedsServer'));
                return;
              }
              setInvite(text);
              void shareTextFile('gionho-invite.txt', t('inviteShareText', { link: text }), 'text/plain');
            });
          }}
        />
        {invite ? (
          <Text selectable style={[styles.payload, { color: colors.ink, borderColor: colors.line }]}>{invite}</Text>
        ) : null}
        <TextInput
          value={joinText}
          onChangeText={setJoinText}
          placeholder={t('joinTitle')}
          placeholderTextColor={colors.muted}
          multiline
          style={[styles.payload, { color: colors.ink, borderColor: colors.line }]}
        />
        <Button
          label={t('joinAction')}
          onPress={() => {
            void household.joinInvite(joinText).then((ok) => setNote(ok ? t('joinOk') : t('joinFail')));
          }}
        />
      </Card>
      <Card>
        <Text style={{ color: colors.ink }}>{transport.id === 'supabase' ? t('syncSupabase') : t('syncLocal')}</Text>
        <Text style={{ color: colors.muted }}>
          {db.outbox.length > 0 ? t('syncPending', { count: db.outbox.length }) : t('syncIdle')}
        </Text>
        {db.lastSyncError ? (
          <>
            <Text style={{ color: colors.chili }}>{t('syncError')}: {t(syncErrorKey(db.lastSyncError))}</Text>
            <Text style={[styles.detail, { color: colors.muted }]} selectable>{db.lastSyncError}</Text>
          </>
        ) : null}
        <ViewRow label={t('offline')} value={db.settings.offline} onChange={household.setOffline} />
        <Button label={t('syncNow')} tone="quiet" onPress={() => void household.flush()} />
      </Card>
      <Button testID="pilot-desk" label={t('pilotDesk')} tone="quiet" onPress={() => router.push('/admin')} />
      <Card>
        <Text style={{ color: colors.ink }}>{t('adsOff')}</Text>
        {pilotConfig.adsEnabled ? <Text style={{ color: colors.muted }}>{t('adsBody')}</Text> : null}
        <Button
          label={db.settings.adsRemoved ? t('removeAdsDone') : t('removeAds')}
          tone="quiet"
          onPress={() => {
            household.purchaseRemoveAds();
            setNote(t('removeAdsDone'));
          }}
        />
      </Card>
      {note ? <Text style={{ color: colors.green, fontWeight: '700' }}>{note}</Text> : null}
    </Screen>
  );
}

function ViewRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const colors = useColors();
  return (
    <Pressable style={styles.switchRow} onPress={() => onChange(!value)}>
      <Text style={{ color: colors.ink, flex: 1 }}>{label}</Text>
      <Switch value={value} onValueChange={onChange} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 18, fontWeight: '800' },
  body: { lineHeight: 22 },
  detail: { fontSize: 12 },
  payload: { minHeight: 80, borderWidth: 1, borderRadius: 12, padding: 10, fontSize: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
