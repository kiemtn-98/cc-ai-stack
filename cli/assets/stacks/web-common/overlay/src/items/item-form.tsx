import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';

type Props = {
  sending: boolean;
  /** "clear" empties the form; call it once the item is saved. */
  onSubmit: (title: string, clear: () => void) => void;
};

export function ItemForm({ sending, onSubmit }: Props) {
  const [title, setTitle] = useState('');

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) onSubmit(title.trim(), () => setTitle(''));
      }}
    >
      <Field className="min-w-0 flex-1">
        <FieldLabel htmlFor="title">New item</FieldLabel>
        <Input id="title" value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <Button type="submit" disabled={sending}>
        {sending ? <Spinner aria-hidden="true" /> : <Plus aria-hidden="true" />}
        Add
      </Button>
    </form>
  );
}
