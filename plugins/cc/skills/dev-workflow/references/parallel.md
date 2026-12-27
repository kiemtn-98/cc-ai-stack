# Parallel work

Run tasks at the same time only when they are independent: no shared module, and only one of them creates a database migration (two migrations made in parallel clash in number or order).

In a project of `cc-ai-stack scaffold`, give each task a worktree with its own ports and databases:

1. Once per project: `npx cc-ai-stack@latest add slots`, then commit. It changes files, so ask first.
2. For each task: `npx cc-ai-stack@latest worktree new <task>` (branch `feat/<task>`, from the current commit), then in that directory `pnpm install`, `pnpm db:up` and a session of its own. For a worktree another tool made, run `worktree adopt` inside it.
3. Merge one branch at a time and run the tests again after each merge.
4. After the merge, `worktree remove <task>` deletes its databases: the user runs it or agrees to it.

Two or three at once is enough for one machine. In other projects, separate the ports, databases and build directories yourself before working in parallel.
