import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text } from 'react-native';
import { useHousehold } from '@/state/store';
import { Button, Header, Screen } from '@/ui/kit';
import { useColors } from '@/ui/theme';

/** Deep-link target: gionho://join/<token>?h=<householdId>&n=<name>. Joining needs an explicit tap. */
export default function JoinScreen() {
  const params = useLocalSearchParams<{ token: string; h?: string; n?: string }>();
  const { t, ready, joinInvite } = useHousehold();
  const colors = useColors();
  const [state, setState] = useState<'idle' | 'busy' | 'ok' | 'failed'>('idle');
  const busy = useRef(false);
  if (!ready) return null;
  const token = String(params.token ?? '');
  const query = new URLSearchParams({ h: String(params.h ?? ''), n: String(params.n ?? '') }).toString();
  const link = `gionho://join/${encodeURIComponent(token)}?${query}`;
  const join = async () => {
    if (busy.current) return;
    busy.current = true;
    setState('busy');
    const ok = await joinInvite(link);
    busy.current = false;
    setState(ok ? 'ok' : 'failed');
  };
  return (
    <Screen>
      <Header title={t('joinTitle')} />
      {params.n ? <Text style={{ color: colors.ink, fontSize: 18, fontWeight: '700' }}>{String(params.n)}</Text> : null}
      {state === 'ok' ? <Text style={{ color: colors.green }}>{t('joinOk')}</Text> : null}
      {state === 'failed' ? <Text style={{ color: colors.chili }}>{t('inviteNeedsServer')}</Text> : null}
      {state !== 'ok' ? <Button testID="join-confirm" label={t('joinAction')} onPress={() => void join()} /> : null}
      <Button tone="quiet" label={t('back')} onPress={() => router.replace('/')} />
    </Screen>
  );
}
