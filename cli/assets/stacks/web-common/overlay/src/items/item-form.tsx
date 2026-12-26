import { Plus } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useT } from '@/i18n';

type Props = {
  sending: boolean;
  /** "clear" empties the form; call it once the item is saved. */
  onSubmit: (title: string, clear: () => void) => void;
};

// False in the HTML of the server and until React has taken it over, true after that.
const never = () => () => {};
const useReady = () => useSyncExternalStore(never, () => true, () => false);

export function ItemForm({ sending, onSubmit }: Props) {
  const t = useT();
  const [title, setTitle] = useState('');
  // A server-rendered page is visible before it works: typing or submitting then would be lost.
  const ready = useReady();

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) onSubmit(title.trim(), () => setTitle(''));
      }}
    >
      <Field className="min-w-0 flex-1">
        <FieldLabel htmlFor="title">{t('items.newItem')}</FieldLabel>
        <Input id="title" value={title} maxLength={200} disabled={!ready} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <Button type="submit" disabled={!ready || sending}>
        {sending ? <Spinner aria-hidden="true" /> : <Plus aria-hidden="true" />}
        {t('items.add')}
      </Button>
    </form>
  );
}
