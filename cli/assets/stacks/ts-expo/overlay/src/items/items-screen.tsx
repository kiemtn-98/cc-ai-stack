import { QueryClient, QueryClientProvider, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { createItem, listItems } from './api';

function Items() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  // isPending only updates on the next render, too late for a double tap.
  const sending = useRef(false);
  const items = useInfiniteQuery({
    queryKey: ['items'],
    queryFn: ({ pageParam }) => listItems(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const listed = items.data?.pages.flatMap((page) => page.items);
  const add = useMutation({
    mutationFn: createItem,
    onSettled: () => {
      sending.current = false;
    },
    onSuccess: () => {
      setTitle('');
      return queryClient.invalidateQueries({ queryKey: ['items'] });
    },
  });

  const submit = () => {
    if (!title.trim() || sending.current) return;
    sending.current = true;
    add.mutate(title.trim());
  };

  return (
    <View style={styles.screen}>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel="New item"
          placeholder="New item"
          value={title}
          maxLength={200}
          onChangeText={setTitle}
          onSubmitEditing={submit}
          style={styles.input}
        />
        <Pressable accessibilityRole="button" disabled={add.isPending} onPress={submit} style={styles.button}>
          <Text style={styles.buttonText}>Add</Text>
        </Pressable>
      </View>
      {add.isError && <Text role="alert">Could not add the item.</Text>}
      {items.isPending && <Text>Loading…</Text>}
      {items.isError && !items.isFetchNextPageError && <Text role="alert">Could not reach the API.</Text>}
      {listed?.length === 0 && <Text>No items yet.</Text>}
      <FlatList
        data={listed}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <Text style={styles.item}>{item.title}</Text>}
        ListFooterComponent={
          <>
            {items.isFetchNextPageError && <Text role="alert">Could not load more items.</Text>}
            {items.hasNextPage && (
              // Also while the list is read again after an addition: a new request would cancel that one.
              <Pressable accessibilityRole="button" disabled={items.isFetching} onPress={() => void items.fetchNextPage()} style={styles.button}>
                <Text style={styles.buttonText}>{items.isFetchingNextPage ? 'Loading…' : 'Load more'}</Text>
              </Pressable>
            )}
          </>
        }
      />
    </View>
  );
}

export function ItemsScreen() {
  // The client lives as long as the screen, so cached data needs no expiry timer (which would also keep Jest running).
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, gcTime: Infinity }, mutations: { gcTime: Infinity } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Items />
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 8, backgroundColor: '#fff' },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#999', borderRadius: 6, padding: 10 },
  button: { justifyContent: 'center', alignItems: 'center', minHeight: 40, paddingHorizontal: 16, borderRadius: 6, backgroundColor: '#208AEF' },
  buttonText: { color: '#fff', fontWeight: '600' },
  item: { paddingVertical: 8 },
});
