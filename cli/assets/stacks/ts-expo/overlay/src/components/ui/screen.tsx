import { createContext, useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';

type Props = {
  children: ReactNode;
  /** Sides kept clear of the notch and the home indicator. A screen under a header leaves out "top". */
  edges?: Edge[];
  /** For a form: it scrolls, and the keyboard does not cover it. */
  scroll?: boolean;
  /** Keeps a short content in the middle. */
  center?: boolean;
};

/** Set around screens that have a bar below them: the bar keeps clear of the home indicator, so they must not too. */
export const BarBelow = createContext(false);

export const ALL_EDGES: Edge[] = ['top', 'bottom', 'left', 'right'];
const UNDER_HEADER: Edge[] = ['bottom', 'left', 'right'];

export function Screen({ children, edges = UNDER_HEADER, scroll = false, center = false }: Props) {
  const theme = useTheme();
  const barBelow = useContext(BarBelow);
  const content = [styles.content, center && styles.center];
  return (
    <SafeAreaView testID="screen" edges={barBelow ? edges.filter((edge) => edge !== 'bottom') : edges} style={[styles.screen, { backgroundColor: theme.background }]}>
      {scroll ? (
        // Android draws the app edge to edge, so the window does not shrink for the keyboard.
        <KeyboardAvoidingView behavior={Platform.OS === 'android' ? 'padding' : undefined} style={styles.screen}>
          <ScrollView contentContainerStyle={[styles.scroll, content]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <View style={[styles.screen, content]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: { padding: 16, gap: 12 },
  center: { justifyContent: 'center' },
});
