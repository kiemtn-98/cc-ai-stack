// Codex and Cursor cannot be relied on to ask the user, so what the guard would ask about is denied too.
import { decide } from './guard.mjs';

const NEXT = 'Do not work around this check. If the command is really needed, ask the user to run it in their own terminal.';

/** The message for the agent when a shell command must not run, or undefined. */
export function denial(command, cwd, options) {
  // .env commands are left alone: a deny would also stop "cp .env.example .env" of a normal setup.
  const result = decide({ tool_name: 'Bash', tool_input: { command }, cwd }, { ...options, envFiles: false });
  return result && `${result.permissionDecisionReason} ${NEXT}`;
}
