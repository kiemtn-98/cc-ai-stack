---
name: ui
description: Use for any task that adds or changes a screen of a web app or an Expo mobile app, even a small one such as a search box or a button - a page, screen, form, list, table, dialog or layout. Keeps it looking and behaving like the rest of the app, with the components and colors of the project and every state covered. Also when the user says "build the screen", "make the page", "improve the UI", "làm màn hình", "làm giao diện", "sửa UI". Not for backend or API work, Flutter or native screens, or a distinctive visual identity for a landing page.
---

# Screens of the app

Aim for a plain, familiar interface that works. The next screen has to look like the last one.

For a screen of the Expo app, read `references/screens-expo.md` after "Before writing": it replaces what "Before writing", "Writing" and "Check" say about web files and tools. The rest applies to both.

## Before writing

This skill does not replace the approval gates. If the task needs a plan and the plan is not approved, write or finish the plan (`dev-workflow`) and change no code.

Read before writing:

1. `docs/ui.md`, if present: decisions already taken.
2. `components.json` and the folder of UI components (`src/components/ui` in a scaffolded app).
3. The color and radius variables (`src/styles/theme.css` in a scaffolded app).
4. One or two existing screens, and the helper that calls the API (`src/lib/api.ts`).

In a project without these files, follow what it already uses. Do not bring a second component library, icon set or HTTP client.

## Writing

- Reuse the components. A missing one in a shadcn/ui project comes from `pnpm dlx shadcn@latest add <name>`, run in the web app; read the diff and keep local changes to existing files. It adds packages with a `^` range: pin the versions it installed, as the rest of the project does. Animations of dialogs and menus come from `tw-animate-css`; add it if the new component needs it and it is not there.
- Colors come from the variables, never literal values in a component.
- Icons from lucide. A decorative icon is hidden from screen readers; a button with only an icon has a label.
- Toasts report the result of an action only. An input error stays next to its input.
- Calls go through the API helper of the project, data through the query library it already has.
- Texts come from `src/i18n` where the app has it: a new one gets a key in `messages/en.json` and in every other language file, and dates and numbers are formatted by the translation library. A literal in a screen is a bug. An error shows a translated sentence, not the `message` of the server.
- Forms follow the form library and schema of the project. The server stays the authority on validation.
- Common screens and their parts are in `references/screens.md`.

## Every screen

- States for loading, empty, error and no permission, each saying what the user can do next.
- Every input has a label; focus is visible; everything works with the keyboard; contrast is enough in light and dark.
- No horizontal scrolling at 320 px, in every language: translated sentences differ in length.

## Another language

Only when the user asks. The app needs the language packs (`use-intl`, `next-intl`, `vue-i18n` or `@nuxtjs/i18n` under `src/i18n`); an app with `messages/en.json` alone has no way to switch, so plan that as its own task. Then, in each app: add the code to the lists in `src/i18n` (and to the framework configuration that names the languages, such as `nuxt.config.ts` or `supportedLocales` in `app.json`), add `messages/<code>.json` with every key, import it where the others are imported (with its plural rules on Expo), and run typecheck and tests.

## Check

A new screen gets at least one test of its states. Run lint, typecheck and tests. Then look at the screen at 320 px and at a desktop width, in light and dark: at most four screenshots per screen, and one more round after fixes. Fix what you see and add a test for any bug.

## A project made by an older version

`cc-ai-stack update` does not change screens. Only when the user asks for the new look, scaffold a fresh project from the same manifest in a temporary directory and bring over the theme, the UI components, the API helper and then one screen at a time, keeping their changes.

## Record

Write lasting decisions about color, density and layout to `docs/ui.md`, one line each with the reason. Skip it when nothing was decided.

## Optional tools

Suggest these; never install them without being asked.

- The official shadcn/ui skill (`pnpm dlx skills add shadcn/ui`) and MCP server (`pnpm dlx shadcn@latest mcp init --client claude`), to look up components.
- Anthropic's `frontend-design` plugin (`/plugin install frontend-design@claude-plugins-official`), only for a landing page. It aims for a distinctive look, the opposite of the screens here.

## Wrap up

When another `dev-*` skill is running, it gives the next step. On its own, end with the "Next step" block defined in `../next/references/transitions.md`.
