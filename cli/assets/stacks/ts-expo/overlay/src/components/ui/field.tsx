import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { Alert } from './alert';
import { Text } from './text';

type Props = Omit<ComponentProps<typeof TextInput>, 'style'> & {
  label: string;
  hint?: string;
  error?: string;
  /** Beside the input, such as the button that sends it: an error below cannot move it. */
  action?: ReactNode;
};

export function Field({ label, hint, error, action, ...input }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Text>{label}</Text>
      <View style={styles.row}>
        <TextInput
          placeholderTextColor={theme.muted}
          {...input}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          style={[styles.input, { color: theme.foreground, borderColor: error ? theme.destructive : theme.input }]}
        />
        {action}
      </View>
      {hint && !error && <Text variant="muted">{hint}</Text>}
      {error && <Alert message={error} />}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 4 },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, fontSize: 16 },
});
