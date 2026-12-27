import { useState } from 'react';
import { Button } from '../components/ui/button';
import { Field } from '../components/ui/field';
import { useT } from '../i18n';

type Props = {
  sending: boolean;
  /** "clear" empties the form; call it once the item is saved. */
  onSubmit: (title: string, clear: () => void) => void;
};

export function ItemForm({ sending, onSubmit }: Props) {
  const t = useT();
  const [title, setTitle] = useState('');
  const submit = () => {
    if (title.trim()) onSubmit(title.trim(), () => setTitle(''));
  };

  return (
    <Field
      label={t('items.newItem')}
      value={title}
      maxLength={200}
      onChangeText={setTitle}
      onSubmitEditing={submit}
      returnKeyType="done"
      action={<Button title={t('items.add')} busy={sending} onPress={submit} />}
    />
  );
}
