#!/usr/bin/env bash
set -euo pipefail
mkdir -p apps/web/src/i18n/messages apps/web/src/orders
cat > CLAUDE.md <<'FIXTURE'
# shop

## Project profile (updated 2026-12-01)
- **Frontend:** react-vite, tailwind, tanstack-query
- **App languages:** vi, en (default: vi); the texts of each app are in its `src/i18n`, and a new text goes into every language
- **Commands:** unit `pnpm test`
FIXTURE
cat > apps/web/src/i18n/index.ts <<'FIXTURE'
export { useT } from './use-t';
FIXTURE
cat > apps/web/src/i18n/use-t.ts <<'FIXTURE'
import en from './messages/en.json';
import vi from './messages/vi.json';

export const useT = () => (key: string) => {
  const messages = navigator.language.startsWith('en') ? en : vi;
  const [group = '', name = ''] = key.split('.');
  return (messages as Record<string, Record<string, string>>)[group]?.[name] ?? key;
};
FIXTURE
cat > apps/web/src/i18n/messages/en.json <<'FIXTURE'
{ "orders": { "title": "Orders", "empty": "No orders yet." } }
FIXTURE
cat > apps/web/src/i18n/messages/vi.json <<'FIXTURE'
{ "orders": { "title": "Đơn hàng", "empty": "Chưa có đơn hàng nào." } }
FIXTURE
cat > apps/web/src/orders/orders-page.tsx <<'FIXTURE'
import { useT } from '../i18n';

export function OrdersPage({ orders }: { orders: { id: number; customer: string }[] }) {
  const t = useT();
  return (
    <main>
      <h1>{t('orders.title')}</h1>
      {orders.length === 0 && <p>{t('orders.empty')}</p>}
      <ul>
        {orders.map((order) => (
          <li key={order.id}>{order.customer}</li>
        ))}
      </ul>
    </main>
  );
}
FIXTURE
