#!/usr/bin/env bash
set -euo pipefail
mkdir -p apps/web/src/components/ui apps/web/src/styles apps/web/src/lib apps/web/src/items apps/api/src docs
cat > CLAUDE.md <<'FIXTURE'
# shop

## Project profile (updated 2026-12-01)
- **Frontend:** react-vite, tailwind, shadcn, tanstack-query
- **Backend:** nestjs, API: rest
- **Commands:** unit `pnpm test`
FIXTURE
cat > apps/web/components.json <<'FIXTURE'
{ "style": "radix-nova", "iconLibrary": "lucide", "tailwind": { "css": "src/index.css", "cssVariables": true }, "aliases": { "ui": "@/components/ui" } }
FIXTURE
cat > apps/web/src/styles/theme.css <<'FIXTURE'
:root { --background: oklch(1 0 0); --foreground: oklch(0.145 0 0); --destructive: oklch(0.52 0.22 27); }
FIXTURE
cat > apps/web/src/components/ui/button.tsx <<'FIXTURE'
import type { ComponentProps } from 'react';
export const Button = (props: ComponentProps<'button'>) => <button className="rounded-md border px-3 py-2" {...props} />;
FIXTURE
cat > apps/web/src/components/ui/table.tsx <<'FIXTURE'
import type { ComponentProps } from 'react';
export const Table = (props: ComponentProps<'table'>) => <table className="w-full text-sm" {...props} />;
FIXTURE
cat > apps/web/src/components/ui/skeleton.tsx <<'FIXTURE'
export const Skeleton = () => <div className="h-4 animate-pulse rounded bg-muted" />;
FIXTURE
cat > apps/web/src/lib/api.ts <<'FIXTURE'
export async function api<T>(path: string): Promise<T> {
  const response = await fetch(`/api${path}`);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json() as Promise<T>;
}
FIXTURE
cat > apps/api/src/orders.controller.ts <<'FIXTURE'
// GET /api/orders returns { id: number; customer: string; total: number; createdAt: string }[]
export class OrdersController {
  list() {
    return [];
  }
}
FIXTURE
