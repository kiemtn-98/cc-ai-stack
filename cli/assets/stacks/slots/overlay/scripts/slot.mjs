// Starts a dev server on the ports of this worktree. "cc-ai-stack worktree" writes the slot into the root ".env";
// without one, or in the main directory (slot 0), the command runs exactly as it is.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const read = (file) => (existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {});

const [command, ...args] = process.argv.slice(2);
const settings = read(fileURLToPath(new URL('../.env', import.meta.url)));
const env = { ...process.env };

if (Number(env.CC_SLOT ?? settings.CC_SLOT) > 0) {
  const app = basename(process.cwd());
  const port = settings[{ api: 'API_PORT', web: 'WEB_PORT', mobile: 'METRO_PORT' }[app]];
  const api = `http://localhost:${settings.API_PORT}`;
  // A "--port" given on the command line, such as by the browser tests, stays. The one written in the script of the
  // API is the port of the main directory.
  const given = args.indexOf('--port');
  if (port) {
    env.PORT = port;
    if (given >= 0 && app === 'api' && args[given + 1] === '3001') args[given + 1] = port;
    // Vite and Expo do not read PORT.
    else if (given < 0 && (command === 'vite' || command === 'expo')) args.push('--port', port);
  }
  if (app === 'web') env.API_URL ??= api;
  if (app === 'mobile') {
    env.RCT_METRO_PORT = port;
    // An address the app already has, such as the one a phone uses, wins.
    const own = ['.env.local', '.env'].some((file) => read(join(process.cwd(), file)).EXPO_PUBLIC_API_URL);
    if (!own) env.EXPO_PUBLIC_API_URL ??= api;
  }
}

const child = spawn(command, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('error', (error) => {
  console.error(`${command}: ${error.message}`);
  process.exit(1);
});
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
