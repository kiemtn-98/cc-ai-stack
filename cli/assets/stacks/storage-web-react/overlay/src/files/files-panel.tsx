'use client';

import { QueryClient, QueryClientProvider, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, useSyncExternalStore, type ChangeEvent } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useT, type MessageKey } from '@/i18n';
import { ApiError } from '../lib/api';
import { deleteFile, downloadFile, listFiles, uploadFile, type StoredFile } from './api';

// What the server says is never shown: each refusal has its own text.
const REFUSALS: Record<number, MessageKey> = { 409: 'files.noSpace', 413: 'files.tooLarge', 415: 'files.wrongType' };
const refusal = (error: unknown): MessageKey => (error instanceof ApiError ? REFUSALS[error.status] : undefined) ?? 'files.uploadFailed';

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** A link would not renew an expired session, so the file is fetched and then handed to the browser. */
async function save({ id, name }: StoredFile): Promise<void> {
  const url = URL.createObjectURL(await downloadFile(id));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const never = () => () => {};
/** A server-rendered page is visible before it works: a file chosen then would be lost. */
const useRunning = () => useSyncExternalStore(never, () => true, () => false);

function Files() {
  const t = useT();
  const running = useRunning();
  const queryClient = useQueryClient();
  const files = useInfiniteQuery({
    queryKey: ['files'],
    queryFn: ({ pageParam }) => listFiles(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const reload = () => queryClient.invalidateQueries({ queryKey: ['files'] });
  const upload = useMutation({ mutationFn: uploadFile, onSuccess: reload });
  const remove = useMutation({ mutationFn: (file: StoredFile) => deleteFile(file.id), onSettled: reload });
  const download = useMutation({ mutationFn: save });

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // So that choosing the same file again is a change.
    event.target.value = '';
    if (file) upload.mutate(file);
  };

  const items = files.data?.pages.flatMap((page) => page.items);
  const problem: MessageKey | undefined = upload.isError
    ? refusal(upload.error)
    : download.isError
      ? 'files.downloadFailed'
      : remove.isError
        ? 'files.deleteFailed'
        : files.isError
          ? 'files.unreachable'
          : undefined;

  return (
    <section aria-labelledby="files-title" className="mt-8 flex flex-col gap-3">
      <h2 id="files-title" className="text-lg font-semibold">
        {t('files.title')}
      </h2>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t('files.choose')}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          disabled={!running || upload.isPending}
          onChange={choose}
          className="min-h-11 text-sm font-normal"
        />
        <span className="text-muted-foreground font-normal">{t('files.hint')}</span>
      </label>
      {upload.isPending && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Spinner aria-hidden="true" />
          {t('files.uploading')}
        </p>
      )}
      {problem && (
        <Alert variant="destructive">
          <AlertDescription>{t(problem)}</AlertDescription>
        </Alert>
      )}
      {items?.length === 0 && <p className="text-muted-foreground py-6 text-center text-sm">{t('files.empty')}</p>}
      {!!items?.length && (
        <ul className="divide-y rounded-xl border">
          {items.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
              <span className="wrap-anywhere min-w-56 flex-1">{file.name}</span>
              <span className="text-muted-foreground text-sm">{sizeText(file.size)}</span>
              <Button variant="outline" aria-label={`${t('files.download')} ${file.name}`} onClick={() => download.mutate(file)}>
                {t('files.download')}
              </Button>
              <Button
                variant="outline"
                aria-label={`${t('files.delete')} ${file.name}`}
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(t('files.deleteConfirm', { name: file.name }))) remove.mutate(file);
                }}
              >
                {t('files.delete')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {files.hasNextPage && (
        <Button className="self-center" disabled={files.isFetching} onClick={() => void files.fetchNextPage()}>
          {t('files.loadMore')}
        </Button>
      )}
    </section>
  );
}

export function FilesPanel() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 }, mutations: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      <Files />
    </QueryClientProvider>
  );
}
