import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { Button } from '../components/ui/button';
import { Field } from '../components/ui/field';
import { useT, type MessageKey } from '../i18n';
import { itemSchema, type ItemValues } from './schema';

type Props = {
  sending: boolean;
  /** "clear" empties the form; call it once the item is saved. */
  onSubmit: (title: string, clear: () => void) => void;
};

export function ItemForm({ sending, onSubmit }: Props) {
  const t = useT();
  const { control, handleSubmit, reset } = useForm<ItemValues>({ resolver: zodResolver(itemSchema), defaultValues: { title: '' } });
  const submit = () => void handleSubmit(({ title }) => onSubmit(title, () => reset()))();

  return (
    <Controller
      control={control}
      name="title"
      render={({ field: { value, onChange, onBlur, ref }, fieldState: { error } }) => (
        <Field
          ref={ref}
          label={t('items.newItem')}
          value={value}
          maxLength={200}
          onChangeText={onChange}
          onBlur={onBlur}
          onSubmitEditing={submit}
          returnKeyType="done"
          error={error?.message ? t(error.message as MessageKey) : undefined}
          action={<Button title={t('items.add')} busy={sending} onPress={submit} />}
        />
      )}
    />
  );
}
