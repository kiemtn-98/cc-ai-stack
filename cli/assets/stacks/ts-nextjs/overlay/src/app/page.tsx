import { FilesPanel } from '@/files/files-panel';
import { ItemsPanel } from '@/items/items-panel';

export default function Home() {
  return (
    <>
      <ItemsPanel />
      <FilesPanel />
    </>
  );
}
