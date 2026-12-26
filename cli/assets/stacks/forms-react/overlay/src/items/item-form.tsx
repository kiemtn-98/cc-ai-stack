import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useT, type MessageKey } from '@/i18n';
import { itemSchema, type ItemValues } from './schema';

type Props = {
  sending: boolean;
  /** "clear" empties the form; call it once the item is saved. */
  onSubmit: (title: string, clear: () => void) => void;
};

// False in the HTML of the server and until React has taken it over, true after that.
const never = () => () => {};
const useReady = () => useSyncExternalStore(never, () => true, () => false);

export function ItemForm({ sending, onSubmit }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ItemValues>({ resolver: zodResolver(itemSchema), defaultValues: { title: '' } });
  // A server-rendered page is visible before it works: typing or submitting then would be lost.
  const ready = useReady();
  const invalid = Boolean(errors.title);
  const t = useT();

  return (
    <form noValidate onSubmit={handleSubmit(({ title }) => onSubmit(title, () => reset()))}>
      <Field>
        <FieldLabel htmlFor="title">{t('items.newItem')}</FieldLabel>
        {/* The button shares the row of the input, so an error below cannot move it. */}
        <div className="flex gap-2">
          <Input
            id="title"
            maxLength={200}
            disabled={!ready}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'title-error' : undefined}
            {...register('title')}
          />
          <Button type="submit" disabled={!ready || sending}>
            {sending ? <Spinner aria-hidden="true" /> : <Plus aria-hidden="true" />}
            {t('items.add')}
          </Button>
        </div>
        {invalid && <FieldError id="title-error">{t(errors.title?.message as MessageKey)}</FieldError>}
      </Field>
    </form>
  );
}
