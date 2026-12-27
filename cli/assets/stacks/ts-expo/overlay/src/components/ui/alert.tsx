import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { useTheme } from '../../theme';
import { Text } from './text';

/** What went wrong, also for a screen reader. */
export function Alert({ message, title = false }: { message: string; title?: boolean }) {
  const theme = useTheme();

  // Android and the web read a live region; iOS has none.
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  return (
    <Text variant={title ? 'title' : 'body'} role="alert" accessibilityLiveRegion="polite" style={!title && { color: theme.destructive }}>
      {message}
    </Text>
  );
}
