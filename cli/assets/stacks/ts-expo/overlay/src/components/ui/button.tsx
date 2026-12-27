import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../theme';
import { Text } from './text';

type Props = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  /** Shows a spinner and ignores presses until the work is done. */
  busy?: boolean;
  variant?: 'primary' | 'link';
};

export function Button({ title, onPress, disabled = false, busy = false, variant = 'primary' }: Props) {
  const theme = useTheme();
  const off = disabled || busy;
  const link = variant === 'link';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={[styles.button, !link && { backgroundColor: theme.primary }, off && styles.off]}
    >
      {busy && <ActivityIndicator color={link ? theme.foreground : theme.onPrimary} />}
      <Text style={link ? styles.link : [styles.title, { color: theme.onPrimary }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 44 points is the smallest area that is easy to hit.
  button: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 8 },
  off: { opacity: 0.5 },
  title: { fontWeight: '600' },
  link: { textAlign: 'center', textDecorationLine: 'underline' },
});
