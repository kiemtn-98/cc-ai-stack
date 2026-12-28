// The button in the header that sets the language of this app, whatever the device is set to.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocales } from 'expo-localization';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { pickLocale, useT } from '.';
import { Text } from '../components/ui/text';
import { backdrop, useTheme } from '../theme';
import { setChoice, useChoice } from './choice';
import { locales, type Locale } from './config';

const KEY = 'language';
// Each language in its own name, so a reader of it finds it.
const NAMES: Record<Locale, string> = { en: 'English', vi: 'Tiếng Việt' };

/** Holds the screens back until the saved choice is known, so they do not show in one language and switch to another. */
export function LanguageGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void (async () => {
      try {
        const saved = await AsyncStorage.getItem(KEY);
        if (locales.includes(saved as Locale)) setChoice(saved as Locale);
      } catch {
        // Without the storage the app follows the device.
      }
      setReady(true);
    })();
  }, []);
  return ready ? children : null;
}

export function LanguageSwitcher() {
  const t = useT();
  const theme = useTheme();
  const choice = useChoice();
  const device = pickLocale(useLocales());
  const current = choice ?? device;
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const choose = (next: Locale | null) => {
    setChoice(next);
    close();
    // A failed save only costs the choice at the next start.
    void (next ? AsyncStorage.setItem(KEY, next) : AsyncStorage.removeItem(KEY)).catch(() => {});
  };

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${t('language.label')}: ${NAMES[current]}`} onPress={() => setOpen(true)} style={styles.trigger}>
        <Text>{current.toUpperCase()}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.center}>
          {/* A press outside closes; screen readers close by picking a language. */}
          <Pressable accessible={false} testID="language-backdrop" onPress={close} style={styles.backdrop} />
          <View accessibilityViewIsModal onAccessibilityEscape={close} style={[styles.panel, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <Text variant="title">{t('language.label')}</Text>
            <View accessibilityRole="radiogroup">
              {[null, ...locales].map((option) => (
                <Pressable
                  key={option ?? 'device'}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: choice === option }}
                  onPress={() => choose(option)}
                  style={styles.option}
                >
                  <Text>{option ? NAMES[option] : t('language.device')}</Text>
                  <Text importantForAccessibility="no">{choice === option ? '✓' : ''}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

/** Options of the header of every screen. */
export const languageOptions = { headerRight: () => <LanguageSwitcher /> };

const styles = StyleSheet.create({
  // 44 points is the smallest area that is easy to hit.
  trigger: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: backdrop },
  panel: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
