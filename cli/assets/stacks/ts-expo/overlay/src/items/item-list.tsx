import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Spinner } from '../components/ui/spinner';
import { Text } from '../components/ui/text';
import { useT } from '../i18n';
import { useTheme } from '../theme';
import type { Item } from './api';

/** The pages after the ones shown. */
type More = { available: boolean; busy: boolean; loading: boolean; failed: boolean; load: () => void };
type Props = {
  items?: Item[];
  loading: boolean;
  failed: boolean;
  more: More;
  /** Reads the list again: after a failure, and when pulled down. */
  reload: () => void;
  reloading: boolean;
};

export function ItemList({ items, loading, failed, more, reload, reloading }: Props) {
  const t = useT();
  const theme = useTheme();
  return (
    <FlatList
      testID="items"
      data={items}
      keyExtractor={(item) => String(item.id)}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={reloading} onRefresh={reload} tintColor={theme.foreground} />}
      renderItem={({ item }) => <Text style={[styles.item, { borderColor: theme.border }]}>{item.title}</Text>}
      ListHeaderComponent={
        failed ? (
          <View style={styles.block}>
            <Alert message={t('items.unreachable')} />
            <Button title={t('error.retry')} onPress={reload} />
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        <View style={styles.block}>
          {loading && <Spinner />}
          {items?.length === 0 && (
            <Text variant="muted" style={styles.empty}>
              {t('items.empty')}
            </Text>
          )}
        </View>
      }
      ListFooterComponent={
        <View style={styles.block}>
          {more.failed && <Alert message={t('items.loadMoreFailed')} />}
          {more.available && (
            <Button title={more.loading ? t('common.loading') : t('items.loadMore')} disabled={more.busy} onPress={more.load} />
          )}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  item: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  empty: { textAlign: 'center', paddingVertical: 24 },
});
