#!/usr/bin/env node
// Codex PreToolUse hook (.codex/hooks.json). Printing nothing lets the command run.
import { denial } from './deny.mjs';
import { runHook } from './lib/hook.mjs';

await runHook(import.meta.url, ({ tool_name: tool, tool_input: params, cwd }) => {
  const reason = tool === 'Bash' && typeof params?.command === 'string' ? denial(params.command, cwd) : undefined;
  return reason && JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  });
});
