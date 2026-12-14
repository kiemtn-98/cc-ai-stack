# {{name}}

Rules for AI coding agents in this repository.

1. Follow the rules and the project profile in `CLAUDE.md`; they apply to every agent, not only Claude Code.
2. The declared stack is in `.claude-stack/project.yaml`.
3. Plans, requirements and decisions live in `docs/`. Read the relevant one before changing code.
4. Do not change code before the plan is approved, and never weaken a test to make it pass. Never delete a Docker volume or reset a local database unless the user agreed to that exact command.
5. Reply and write documents in English; code, commits and pull requests are in English.
6. Step-by-step rules are in `docs/ai-rules/`: read `workflow.md` first, then the file for the step you are on (`test-matrix.md`, `plan.md`, `implement.md`, `bugfix.md`, `review.md`, `deploy.md`, `next-step.md`).
