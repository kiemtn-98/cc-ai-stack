// Stops the process on a missing or wrong variable. The container runs it before the migrations.
import './env';
import { checkEnvironment } from './config';
import { AppLogger } from './logging/app-logger';
import { storageSettings } from './storage/settings';

try {
  checkEnvironment(process.env);
  storageSettings(process.env);
} catch (error) {
  new AppLogger().error((error as Error).message);
  process.exit(1);
}
