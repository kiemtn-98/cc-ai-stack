import { Link } from 'expo-router';
import { StyleSheet } from 'react-native';
import { Screen } from '../components/ui/screen';
import { Text } from '../components/ui/text';
import { useT } from '../i18n';

export default function NotFound() {
  const t = useT();
  return (
    <Screen center>
      <Text variant="title">{t('notFound.title')}</Text>
      <Link href="/" replace style={styles.link}>
        <Text style={styles.text}>{t('notFound.home')}</Text>
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // 44 points high, like a button.
  link: { paddingVertical: 13 },
  text: { textDecorationLine: 'underline' },
});
