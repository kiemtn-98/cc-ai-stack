// First, so errors raised while the rest loads are reported.
import './observability';
import './i18n/start';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { AppShell } from './components/app-shell';
import { ErrorBoundary } from './components/error-boundary';
import { FilesPanel } from './files/files-panel';
import { ItemsPanel } from './items/items-panel';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppShell title="__PROJECT_NAME__">
      <ErrorBoundary>
        <ItemsPanel />
        <FilesPanel />
      </ErrorBoundary>
    </AppShell>
  </StrictMode>,
);
