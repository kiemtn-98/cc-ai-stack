#!/usr/bin/env bash
set -euo pipefail
mkdir -p apps/mobile/src/app apps/mobile/src/components/ui apps/mobile/src/lib apps/mobile/src/items apps/api/src
cat > CLAUDE.md <<'FIXTURE'
# shop

## Project profile (updated 2026-12-01)
- **Frontend:** react-vite, tailwind, tanstack-query
- **Mobile:** expo (React Native), Expo Router, tanstack-query
- **Backend:** nestjs, API: rest
- **Commands:** unit `pnpm test`
FIXTURE
cat > apps/mobile/src/theme.ts <<'FIXTURE'
import { useColorScheme } from 'react-native';

export const colors = {
  light: { background: '#ffffff', foreground: '#0a0a0a', muted: '#636363', border: '#e5e5e5' },
  dark: { background: '#0a0a0a', foreground: '#fafafa', muted: '#a4a4a4', border: '#262626' },
};
export const useTheme = () => colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
FIXTURE
cat > apps/mobile/src/components/ui/text.tsx <<'FIXTURE'
import { Text as NativeText, type TextProps } from 'react-native';
import { useTheme } from '../../theme';

export const Text = ({ style, ...props }: TextProps) => <NativeText {...props} style={[{ color: useTheme().foreground }, style]} />;
FIXTURE
cat > apps/mobile/src/components/ui/screen.tsx <<'FIXTURE'
import type { ReactNode } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';

export const Screen = ({ children }: { children: ReactNode }) => (
  <SafeAreaView style={{ flex: 1, padding: 16, backgroundColor: useTheme().background }}>{children}</SafeAreaView>
);
FIXTURE
cat > apps/mobile/src/components/ui/button.tsx <<'FIXTURE'
import { Pressable } from 'react-native';
import { Text } from './text';

export const Button = ({ title, onPress }: { title: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 44, justifyContent: 'center' }}>
    <Text>{title}</Text>
  </Pressable>
);
FIXTURE
cat > apps/mobile/src/components/ui/alert.tsx <<'FIXTURE'
import { Text } from './text';

export const Alert = ({ message }: { message: string }) => <Text role="alert">{message}</Text>;
FIXTURE
cat > apps/mobile/src/components/ui/spinner.tsx <<'FIXTURE'
import { ActivityIndicator } from 'react-native';

export const Spinner = () => <ActivityIndicator accessibilityLabel="Loading" />;
FIXTURE
cat > apps/mobile/src/lib/api.ts <<'FIXTURE'
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`Request failed (${status})`);
  }
}

export async function api<T>(path: string): Promise<T> {
  const response = await fetch(`${process.env.EXPO_PUBLIC_API_URL}/api${path}`);
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<T>;
}
FIXTURE
cat > apps/mobile/src/app/index.tsx <<'FIXTURE'
import { OrderList } from '../items/order-list';

export default OrderList;
FIXTURE
cat > apps/mobile/src/items/order-list.tsx <<'FIXTURE'
import { Screen } from '../components/ui/screen';
import { Text } from '../components/ui/text';

export const OrderList = () => (
  <Screen>
    <Text>Orders</Text>
  </Screen>
);
FIXTURE
cat > apps/api/src/orders.controller.ts <<'FIXTURE'
// GET /api/orders/:id returns { id: number; customer: string; total: number; createdAt: string }, or 404
export class OrdersController {
  get() {
    return undefined;
  }
}
FIXTURE
