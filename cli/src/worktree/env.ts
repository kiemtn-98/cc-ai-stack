// The part of a worktree's ".env" that keeps it apart from the other ones: its ports, databases and compose project.
import { randomBytes } from 'node:crypto';

/** The ports of slot 0, the main directory. Slot n adds n * 10 to each. */
export const BASE_PORTS = { DB_PORT: 5432, DB_TEST_PORT: 5433, API_PORT: 3001, WEB_PORT: 3000, METRO_PORT: 8081 } as const;
export const MAX_SLOT = 9;

export const portsOf = (slot: number): Record<keyof typeof BASE_PORTS, number> =>
  Object.fromEntries(Object.entries(BASE_PORTS).map(([name, port]) => [name, port + slot * 10])) as Record<keyof typeof BASE_PORTS, number>;

/** A line that gives a variable a value, however the file writes it. */
const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*)$/;
const nameOf = (line: string): string => ASSIGNMENT.exec(line)?.[1] ?? '';

/** The key ".env.example" carries, the same in every worktree. */
const SHARED_SECRET = 'local-development-secret-not-for-production';

const START = '# >>> cc-ai-stack slot';
const END = '# <<< cc-ai-stack slot';

const slotPorts = (base: number): number[] => Array.from({ length: MAX_SLOT + 1 }, (_, slot) => base + slot * 10);

/** The value with the port of this slot, or undefined when it does not point at a port of this project on this machine. */
function move(value: string, before: RegExp, known: number[], port: number): string | undefined {
  let moved = false;
  const next = value.replace(before, (whole, host: string, found: string) => {
    if (!known.includes(Number(found))) return whole;
    moved = true;
    return whole.replace(`${host}:${found}`, `${host}:${port}`);
  });
  return moved ? next : undefined;
}

const DATABASE = /@(localhost|127\.0\.0\.1):(\d+)(?=[/?"']|$)/g;
const ORIGIN = /\/\/(localhost|127\.0\.0\.1):(\d+)(?=[/,"'\s]|$)/g;

/**
 * Puts the block of the slot at the end of the text. The other lines of the same names are commented out, so every tool
 * reads one value. "shared" names the databases the slot could not move.
 */
export function slotEnv(text: string, slot: number, project: string): { text: string; shared: string[] } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  // The last line of a name is the one the tools read.
  const last = new Map(lines.map((line) => ASSIGNMENT.exec(line)).filter((match) => match !== null).map((match) => [match[1]!, match[2]!.trim()]));
  const start = lines.findIndex((line) => line.startsWith(START));
  const end = lines.findIndex((line, index) => index > start && line.startsWith(END));
  const previous = start >= 0 && end >= 0 ? lines.splice(start, end - start + 1).slice(1, -1) : [];

  const ports = portsOf(slot);
  const values: Record<string, string> = {
    CC_SLOT: String(slot),
    COMPOSE_PROJECT_NAME: project,
    ...Object.fromEntries(Object.entries(ports).map(([name, port]) => [name, String(port)])),
    PORT: String(ports.API_PORT),
  };

  const shared: string[] = [];
  for (const [name, portName] of [
    ['DATABASE_URL', 'DB_PORT'],
    ['DATABASE_URL_TEST', 'DB_TEST_PORT'],
  ] as const) {
    const value = last.get(name);
    if (!value) continue;
    // The project may run its databases on ports of its own, which its file then names.
    const next = move(value, DATABASE, [...slotPorts(BASE_PORTS[portName]), Number(last.get(portName))], ports[portName]);
    if (next === undefined) shared.push(name);
    else values[name] = next;
  }
  const origins = last.get('CORS_ORIGINS');
  const moved = origins ? move(origins, ORIGIN, slotPorts(BASE_PORTS.METRO_PORT), ports.METRO_PORT) : undefined;
  if (moved !== undefined) values.CORS_ORIGINS = moved;

  // Browsers share the cookies of "localhost" between ports. With one key, a sign-in of one worktree would be accepted
  // by another, as whoever has the same user id there.
  const made = previous.find((line) => nameOf(line) === 'JWT_SECRET');
  const secret = made === undefined ? undefined : ASSIGNMENT.exec(made)![2]!;
  if (secret ?? last.get('JWT_SECRET') === SHARED_SECRET) values.JWT_SECRET = secret ?? randomBytes(32).toString('hex');

  const managed = (line: string) => Object.hasOwn(values, nameOf(line));
  // What the user added to the block, or changed to something the slot leaves alone, moves above it.
  const body = [...lines.map((line) => (managed(line) ? `# ${line}` : line)), ...previous.filter((line) => !managed(line))];
  while (body.at(-1) === '') body.pop();
  const block = [`${START} ${slot}: written by "cc-ai-stack worktree"`, ...Object.entries(values).map(([k, v]) => `${k}=${v}`), END];
  return { text: [...body, ...(body.length ? [''] : []), ...block, ''].join(eol), shared };
}
