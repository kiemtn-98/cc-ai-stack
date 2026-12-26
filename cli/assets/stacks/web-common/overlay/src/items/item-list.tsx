import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Item } from './api';

/** The pages after the ones shown. */
type More = { available: boolean; busy: boolean; loading: boolean; failed: boolean; load: () => void };
type Props = { items?: Item[]; loading: boolean; failed: boolean; more: More };

export function ItemList({ items, loading, failed, more }: Props) {
  return (
    <>
      {failed && (
        <Alert variant="destructive">
          <AlertDescription>Could not reach the API.</AlertDescription>
        </Alert>
      )}
      {loading && (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">Loading…</span>
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      )}
      {items?.length === 0 && <p className="text-muted-foreground py-6 text-center text-sm">No items yet.</p>}
      {!!items?.length && (
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="wrap-anywhere whitespace-normal">{item.title}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      {more.failed && (
        <Alert variant="destructive">
          <AlertDescription>Could not load more items.</AlertDescription>
        </Alert>
      )}
      {more.available && (
        <Button className="self-center" disabled={more.busy} onClick={more.load}>
          {more.loading && <Spinner aria-hidden="true" />}
          Load more
        </Button>
      )}
    </>
  );
}
