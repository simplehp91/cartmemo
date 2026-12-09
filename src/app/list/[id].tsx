import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatDate } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { normalizeReceiptName } from '@/domain/normalize';
import { lastObservationPerBranch } from '@/domain/prices';
import { findShrinkflation } from '@/domain/shrinkflation';
import { formatPackSize } from '@/domain/units';
import type { ListItem } from '@/domain/types';
import { useHousehold } from '@/state/store';
import { Button, Header, Meta, Screen, Snackbar } from '@/ui/kit';
import { useColors } from '@/ui/theme';
import { testLabel } from '@/ui/testLabel';

export default function ListDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const listId = Array.isArray(id) ? id[0] : id;
  const { db, t, locale, ready, addItem, toggleItem, deleteItem, deleteList, renameList, undo, dismissUndo, logPriceView } = useHousehold();
  const colors = useColors();
  const [draft, setDraft] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  if (!ready || !db || !listId) return null;
  const list = db.lists.find((row) => row.id === listId && row.deletedAt == null);
  if (!list) return <Screen><Header title={t('listsHeading')} back /></Screen>;

  const items = db.items.filter((item) => item.listId === list.id && item.deletedAt == null);
  const suggestions = db.productLines
    .filter((product) => {
      if (product.deletedAt || !draft.trim()) return false;
      const query = normalizeReceiptName(draft);
      const name = normalizeReceiptName(product.name);
      return name.includes(query) && name !== query;
    })
    .slice(0, 5);

  const submit = (name: string) => {
    addItem(list.id, name);
    setDraft('');
    Keyboard.dismiss(); // the undo bar lives at the bottom, behind the keyboard otherwise
  };

  return (
    <Screen
      overlay={
        undo ? <Snackbar text={undo.text} action={t('undo')} onAction={() => { undo.run(); dismissUndo(); }} /> : undefined
      }
    >
      <Header
        title={list.name}
        back
        right={
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('renameList')}
              onPress={() => {
                setNameDraft(list.name);
                setEditingName(true);
              }}
              style={styles.headerAction}
            >
              <Text style={{ color: colors.green, fontWeight: '700' }}>✎</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t('delete')} onPress={() => deleteList(list.id)} style={styles.headerAction}>
              <Text style={{ color: colors.chili, fontWeight: '700' }}>{t('delete')}</Text>
            </Pressable>
          </View>
        }
      />
      {editingName ? (
        <TextInput
          value={nameDraft}
          onChangeText={setNameDraft}
          onBlur={() => {
            renameList(list.id, nameDraft);
            setEditingName(false);
          }}
          style={[styles.rename, { color: colors.ink, borderColor: colors.line }]}
        />
      ) : null}
      <View style={[styles.addRow, { backgroundColor: colors.card, borderColor: colors.line }]}>
        <TextInput
          testID="add-item-input"
          accessibilityLabel={testLabel("add-item-input")}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={() => submit(draft)}
          autoCorrect={false}
          returnKeyType="done"
          placeholder={t('addItemPlaceholder')}
          placeholderTextColor={colors.muted}
          style={[styles.addInput, { color: colors.ink }]}
        />
        <Pressable
          testID="add-item-button"
          accessibilityLabel={testLabel("add-item-button")}
          onPress={() => submit(draft)}
          style={[styles.addButton, { backgroundColor: colors.green }]}
        >
          <Text style={{ color: colors.greenInk, fontWeight: '800' }}>{t('add')}</Text>
        </Pressable>
      </View>
      {suggestions.map((product) => (
        <Pressable key={product.id} accessibilityRole="button" style={styles.suggestion} onPress={() => submit(product.name)}>
          <Text style={{ color: colors.green, fontWeight: '600' }}>{product.name}</Text>
        </Pressable>
      ))}
      <Button
        testID="capture-receipt"
        label={t('capture')}
        onPress={() => router.push({ pathname: '/receipt/capture', params: { listId: list.id } })}
      />
      <Section id="todo" title={t('stillNeed')} items={items.filter((item) => !item.checked)} />
      <Section id="bought" title={t('bought')} items={items.filter((item) => item.checked)} />
      {items.length === 0 ? <Text style={{ color: colors.muted }}>{t('emptyItems')}</Text> : null}
    </Screen>
  );

  function Section({ id, title, items: rows }: { id: string; title: string; items: ListItem[] }) {
    if (rows.length === 0) return null;
    return (
      <View style={styles.section}>
        <Text testID={`section-${id}`} accessibilityLabel={testLabel(`section-${id}`)} style={[styles.sectionTitle, { color: colors.muted }]}>{title}</Text>
        {rows.map((item) => {
          const latest = item.productLineId ? lastObservationPerBranch(db!.observations, item.productLineId)[0] : undefined;
          const branch = latest ? db!.branches.find((row) => row.id === latest.branchId) : undefined;
          const shrunk = item.productLineId
            ? db!.branches.some((row) => findShrinkflation(db!.observations, item.productLineId as string, row.id))
            : false;
          const size = latest
            ? formatPackSize(latest.sizeAmount, latest.sizeUnit, latest.packCount, t('piecesWord'))
            : item.sizeLabel;
          return (
            <View key={item.id} style={[styles.item, { backgroundColor: colors.card, borderColor: colors.line, opacity: item.checked ? 0.55 : 1 }]}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.checked }}
                accessibilityLabel={testLabel(`item-check-${itemTestKey(item)}`) ?? item.name}
                testID={`item-check-${itemTestKey(item)}`}
                onPress={() => toggleItem(item.id)}
                hitSlop={6}
                style={styles.checkHit}
              >
                <View style={[styles.check, { borderColor: item.checked ? colors.green : colors.line, backgroundColor: item.checked ? colors.green : 'transparent' }]}>
                  {item.checked ? <Text style={{ color: colors.greenInk, fontWeight: '800' }}>✓</Text> : null}
                </View>
              </Pressable>
              <Pressable
                style={styles.itemBody}
                accessibilityLabel={testLabel(`item-open-${itemTestKey(item)}`)}
                accessibilityRole="button"
                testID={`item-open-${itemTestKey(item)}`}
                onPress={() => {
                  if (item.productLineId) logPriceView(item.productLineId);
                  router.push({ pathname: '/item/[id]', params: { id: item.id } });
                }}
              >
                <Text style={[styles.itemName, { color: colors.ink }]}>{item.name}</Text>
                <Text style={{ color: colors.muted }}>
                  {[latest?.pricePostDiscountMinor != null ? formatMoney(latest.pricePostDiscountMinor, latest.currency) : null, size, branch?.name, latest ? formatDate(latest.observedOn, locale) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <View style={styles.badges}>
                  <Meta>{t(`cat_${item.categoryId}` as 'cat_other')}</Meta>
                  {latest ? <Meta tone="green">{t('badgePurchased')}</Meta> : null}
                  {shrunk ? <Meta tone="chili">{t('shrinkTitle')}</Meta> : null}
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`${t('delete')}: ${item.name}`} onPress={() => deleteItem(item.id)} style={styles.deleteHit}>
                <Text style={{ color: colors.muted, fontSize: 20 }}>×</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    );
  }
}

/** Stable id for UI tests: sample rows by their fixed id (their name depends on the language), typed rows by name. */
function itemTestKey(item: ListItem): string {
  return item.id.startsWith('item_') ? item.id : item.name;
}

const styles = StyleSheet.create({
  rename: { borderWidth: 1, borderRadius: 12, padding: 10, fontSize: 18 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  addRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 16, paddingLeft: 12 },
  addInput: { flex: 1, minHeight: 48, fontSize: 16 },
  addButton: { margin: 6, minHeight: 44, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  suggestion: { minHeight: 44, justifyContent: 'center' },
  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  item: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 16, paddingRight: 8 },
  checkHit: { width: 52, minHeight: 64, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  itemBody: { flex: 1, gap: 3, paddingVertical: 12 },
  itemName: { fontSize: 17, fontWeight: '600', lineHeight: 22 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  headerAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  deleteHit: { width: 44, minHeight: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
});
