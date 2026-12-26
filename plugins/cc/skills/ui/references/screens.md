# Common screens

## List with filter and paging

- Filters and page number live in the URL when the app has a router, so reload and back keep them.
- The server filters and pages. Do not load everything to filter in the browser.
- An empty result of a filter says so and offers to clear it; an empty list offers to create the first one.
- A table scrolls inside its own box, or becomes cards, so the page never scrolls sideways.
- Advanced tables (sorting, column control): `@tanstack/react-table`, or `@tanstack/vue-table` in Vue.
- Dates: format with `Intl.DateTimeFormat`; add `date-fns` only for date arithmetic.

## Create and edit form

- One schema per form, with the limits of the API; errors next to the inputs and focus on the first one.
- Disable the submit button while sending and ignore a second submit.
- On a server error keep what was typed and say what to do.
- After saving, refresh the data the screen shows and report the result once.

## Detail

- A title that names the record, the main actions next to it, and a way back to the list.
- An unknown id shows "not found", not an empty page or a crash.

## Confirm before deleting

- A dialog that names what will be deleted; the safe choice has the focus.
- The destructive button uses the destructive variant and repeats the verb ("Delete order").
- Close on Escape and return the focus to where it was.

## Routing

A React + Vite or Vue + Vite app from the scaffold has no router. When one is added, add a "not found" page and keep the error boundary around the routes.
