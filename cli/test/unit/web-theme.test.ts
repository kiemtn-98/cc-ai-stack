import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The border is what shows where a field is, so it needs 3:1 against what it sits on (WCAG 1.4.11).

type Color = { gray: number; alpha: number };

// Grays only, written as oklch(L 0 0) or oklch(L 0 0 / A%). Returns the sRGB value from 0 to 1.
const parse = (value: string): Color => {
  const found = /^oklch\(([\d.]+) 0 0(?: \/ ([\d.]+)%)?\)$/.exec(value);
  if (!found) throw new Error(`not a gray in oklch: ${value}`);
  const linear = Number(found[1]) ** 3;
  const gray = linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
  return { gray, alpha: found[2] ? Number(found[2]) / 100 : 1 };
};
const luminance = (gray: number) => (gray <= 0.04045 ? gray / 12.92 : ((gray + 0.055) / 1.055) ** 2.4);
// Browsers blend a see-through color in sRGB.
const contrast = (color: Color, on: Color) => {
  const blended = color.gray * color.alpha + on.gray * (1 - color.alpha);
  const [high, low] = [luminance(blended), luminance(on.gray)].sort((a, b) => b - a);
  return (high! + 0.05) / (low! + 0.05);
};

describe.each(['web-common', 'web-common-vue'])('[SF-01] theme.css of %s', (pack) => {
  const css = readFileSync(join(__dirname, '../../assets/stacks', pack, 'overlay/src/styles/theme.css'), 'utf8');
  const [light, dark] = css.split('@media (prefers-color-scheme: dark)');
  const color = (block: string, name: string) => parse(new RegExp(`--${name}: ([^;]+);`).exec(block)![1]!);

  it.each([['light', light!], ['dark', dark!]])('shows the border of a field in %s mode', (_, block) => {
    for (const surface of ['background', 'card']) {
      expect(contrast(color(block, 'input'), color(block, surface)), surface).toBeGreaterThanOrEqual(3);
    }
  });
});
