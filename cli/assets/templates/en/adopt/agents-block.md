## AI workflow (cc-ai-stack)

{{#if hasManifest}}The detected stack is in `.claude-stack/project.yaml`.
{{/if}}**Existing rules take priority** over this block: everything else in this file{{#if rules}}, and {{rules}}{{/if}}.

- Survey the code and save a plan in `docs/` before changing code; wait for approval.
- Never commit secrets. Never run tests against a database holding real data.
- Never delete a Docker volume or reset a local database unless the user agreed to that exact command.
- Step-by-step rules are in `docs/ai-rules/`: read `workflow.md` first, then the file for the step you are on (`test-matrix.md`, `plan.md`, `implement.md`, `bugfix.md`, `review.md`, `deploy.md`, `next-step.md`).
