import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { resolveBanner } from '@/ads/placement';
import { shareTextFile } from '@/data/shareText';
import { formatDate, jstWeekKey, jstWeekRange } from '@/domain/dates';
import { evaluatePilot, metricsByHouseholdWeek, metricsCsv } from '@/domain/metrics';
import { buildPilotExport } from '@/domain/pilotExport';
import { pilotConfig } from '@/pilot/config';
import { useHousehold } from '@/state/store';
import { Button, Card, Header, Screen } from '@/ui/kit';
import { useColors } from '@/ui/theme';

export default function SummaryScreen() {
  const { db, t, locale, ready } = useHousehold();
  const colors = useColors();
  const [preview, setPreview] = useState<string | null>(null);
  if (!ready || !db) return <Screen><Text style={{ color: colors.muted }}>{t('loading')}</Text></Screen>;

  const week = jstWeekKey(new Date().toISOString());
  const range = jstWeekRange(new Date().toISOString());
  const rows = metricsByHouseholdWeek(db.events);
  const current = rows.find((row) => row.householdId === db.settings.householdId && row.jstWeek === week);
  const score = evaluatePilot(db.events, {
    pilotStartJst: db.settings.pilotStartJst,
    denominator: pilotConfig.denominator,
  });
  const banner = resolveBanner({
    adsEnabled: pilotConfig.adsEnabled,
    adsRemoved: db.settings.adsRemoved,
    placement: 'summary',
  });

  return (
    <Screen>
      <Header title={t('summaryTitle')} />
      <Text style={{ color: colors.muted }}>{t('thisWeek')} · {formatDate(range.start, locale)} – {formatDate(range.end, locale)}</Text>
      <Card>
        <Stat label={t('receiptsThisWeek')} value={current?.receiptSubmitted ?? 0} />
        <Stat label={t('viewsThisWeek')} value={current?.priceHistoryViewedSelf ?? 0} />
        <Stat label={t('decisionsThisWeek')} value={current?.purchaseDecisionReported ?? 0} />
      </Card>
      <Card>
        <Text style={[styles.heading, { color: colors.ink }]}>{t('scoreTitle')}</Text>
        <Score label={t('scoreWeek1')} value={score.week1ReceiptHouseholds} pass={score.week1Pass} />
        <Score label={t('scoreWeek2')} value={score.week2ReturnHouseholds} pass={score.week2Pass} />
        <Score label={t('scoreDecision')} value={score.decisionHouseholds} pass={score.decisionPass} />
        <Text style={{ color: colors.muted, lineHeight: 20 }}>{t('denominatorNote')}</Text>
      </Card>
      <Button
        label={t('exportMetrics')}
        onPress={() => {
          const csv = metricsCsv(rows, score);
          setPreview(csv);
          void shareTextFile(`gionho-${week}.csv`, csv, 'text/csv');
        }}
      />
      <Button
        tone="quiet"
        testID="export-pilot-json"
        label={t('exportPilotJson')}
        onPress={() => {
          const file = buildPilotExport({
            householdId: db.settings.householdId,
            deviceId: db.settings.pseudonymousId,
            pilotStartJst: db.settings.pilotStartJst,
            events: db.events,
          });
          void shareTextFile(`gionho-pilot-${db.settings.householdId.slice(0, 8)}.json`, JSON.stringify(file, null, 2), 'application/json');
        }}
      />
      {preview ? <Text selectable style={[styles.csv, { color: colors.ink }]}>{preview}</Text> : null}
      {banner.show ? (
        <Card>
          <Text style={{ color: colors.muted, fontWeight: '800' }}>{t('adsLabel')}</Text>
          <Text style={{ color: colors.ink }}>{t('adsBody')}</Text>
        </Card>
      ) : null}
    </Screen>
  );

  function Stat({ label, value }: { label: string; value: number }) {
    return (
      <Text style={[styles.stat, { color: colors.ink }]}>
        {label} <Text style={styles.num}>{value}</Text>
      </Text>
    );
  }

  function Score({ label, value, pass }: { label: string; value: number; pass: boolean }) {
    return (
      <Text style={{ color: pass ? colors.green : colors.ink }}>
        {label}: {value}/{score.denominator} · {pass ? t('scorePass') : t('scoreFail')}
      </Text>
    );
  }
}

const styles = StyleSheet.create({
  heading: { fontSize: 18, fontWeight: '800' },
  stat: { fontSize: 16 },
  num: { fontVariant: ['tabular-nums'], fontWeight: '800' },
  csv: { fontSize: 12, lineHeight: 18 },
});
