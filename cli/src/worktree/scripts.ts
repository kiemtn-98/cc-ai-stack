// The "dev" scripts that have to go through "scripts/slot.mjs": those whose server does not read its port from the root ".env".

const WRAPPER = 'node ../../scripts/slot.mjs ';
/** What the packs and generators start. Anything else is the user's own command, which is left alone. */
const KNOWN = /^(next|nuxt|vite|expo|uv)( |$)/;

/** The script through the wrapper, unchanged when it already is, or undefined when it is not one of ours to change. */
export function slotScript(script: string): string | undefined {
  if (script.startsWith(WRAPPER)) return script;
  return KNOWN.test(script) ? `${WRAPPER}${script}` : undefined;
}
