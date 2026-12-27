import { ActivityIndicator } from 'react-native';
import { useT } from '../../i18n';
import { useTheme } from '../../theme';

export function Spinner() {
  const t = useT();
  const theme = useTheme();
  return <ActivityIndicator accessible accessibilityRole="progressbar" accessibilityLabel={t('common.loading')} color={theme.foreground} />;
}
