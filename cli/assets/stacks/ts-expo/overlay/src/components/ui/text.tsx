import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { useTheme } from '../../theme';

type Props = TextProps & { variant?: 'body' | 'muted' | 'title' };

/** Text in the color of the theme. It follows the text size of the device. */
export function Text({ variant = 'body', style, ...props }: Props) {
  const theme = useTheme();
  return (
    <NativeText
      accessibilityRole={variant === 'title' ? 'header' : undefined}
      {...props}
      style={[styles[variant], { color: variant === 'muted' ? theme.muted : theme.foreground }, style]}
    />
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 16 },
  muted: { fontSize: 14 },
  title: { fontSize: 20, fontWeight: '600' },
});
