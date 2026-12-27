# Screens of the app

Use for any task that adds or changes a screen of the web or the Expo app. Aim for a plain, familiar interface; the next screen has to look like the last one.

If the task needs a plan and the plan is not approved, write the plan (`plan.md`) and change no code.

## Read before writing

`docs/ui.md` if present, the UI components and color variables of the project, one existing screen, and the helper that calls the API.

## Writing

- Reuse the components and icons of the project; do not bring a second library. A missing shadcn/ui component comes from `pnpm dlx shadcn@latest add <name>`; read the diff and pin the packages it added.
- Colors come from the variables, not literal values.
- Logic of a screen lives in `src/<feature>`, not in the page or route file: coverage does not measure those.
- Calls go through the API helper; forms use the project's form library and schema, and the server stays the authority.
- Texts come from `src/i18n` where the app has it: add a key in every language, never a literal in a screen.
- Toasts report the result of an action only; input errors stay next to the input.

## Every screen

- States for loading, empty, error and no permission.
- Labelled inputs, visible focus, keyboard use, enough contrast in light and dark.
- No horizontal scrolling at 320 px.

## Expo app

- Build from `src/components/ui` (`Screen`, `Text`, `Field`, `Button`, `Alert`, `Spinner`), colors from `useTheme()` of `src/theme.ts`; no literal color, no component or styling library.
- A route file in `src/app` only shows a screen of `src/<feature>`.
- Calls go through `api()` of `src/lib/api.ts`.
- Lists use `FlatList`, with pull to refresh and a retry after a failure.
- Controls are at least 44 points high, follow the text size of the device and have a label or role; a result that only shows on screen is also announced (`AccessibilityInfo`).
- Check on a device or emulator in light and dark when you can; say so when you could not.

A new screen gets at least one test of its states. Check the screen at two widths, light and dark. Write lasting decisions about color and layout to `docs/ui.md`.
