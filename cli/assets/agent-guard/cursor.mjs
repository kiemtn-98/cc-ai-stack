#!/usr/bin/env node
// Cursor beforeShellExecution hook (.cursor/hooks.json).
import { denial } from './deny.mjs';
import { runHook } from './lib/hook.mjs';

await runHook(import.meta.url, ({ command, cwd, workspace_roots: roots }) => {
  if (typeof command !== 'string') return undefined;
  const reason = denial(command, cwd || roots?.[0] || process.cwd());
  if (!reason) return JSON.stringify({ permission: 'allow' });
  // Published descriptions of the hook disagree on the casing of the message fields, so both are sent.
  return JSON.stringify({ permission: 'deny', agent_message: reason, user_message: reason, agentMessage: reason, userMessage: reason });
});
