// "pnpm files:clean [--dry-run] [--force]": removes files nothing points to (an upload cut off, a deletion that failed).
// In a container: node dist/storage/clean
import '../env';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { FilesService } from './files.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const dryRun = process.argv.includes('--dry-run');
  try {
    const removed = await app.get(FilesService).clean({ dryRun, force: process.argv.includes('--force') });
    console.log(`${dryRun ? 'Would remove' : 'Removed'} ${removed} files.`);
  } finally {
    await app.close();
  }
}
main().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
