#!/usr/bin/env bash
set -euo pipefail
mkdir -p apps/web/src/i18n/messages apps/web/src/orders
cat > CLAUDE.md <<'FIXTURE'
# shop

## Project profile (updated 2026-12-01)
- **Frontend:** react-vite, tailwind, tanstack-query
- **Commands:** unit `pnpm test`
FIXTURE
cat > apps/web/package.json <<'FIXTURE'
{ "name": "web", "dependencies": { "react": "19.2.0", "@tanstack/react-query": "5.108.6" } }
FIXTURE
cat > apps/web/src/i18n/index.ts <<'FIXTURE'
// Every text of the screens comes from here. The app has one language: "messages/en.json".
import en from './messages/en.json';

export const useT = () => (key: string) => {
  const [group = '', name = ''] = key.split('.');
  return (en as Record<string, Record<string, string>>)[group]?.[name] ?? key;
};
FIXTURE
cat > apps/web/src/i18n/messages/en.json <<'FIXTURE'
{ "orders": { "title": "Orders", "empty": "No orders yet." } }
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
