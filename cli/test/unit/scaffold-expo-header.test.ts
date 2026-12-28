// The header of the Expo app that generated projects get.
import { describe, expect, it } from 'vitest';
import { readAsset } from '../../src/assets-dir';

describe('the header of a new Expo app', () => {
  // From SDK 58 a Stack header is transparent by default on iOS 26: the screen starts
  // behind it, so the header and the status bar cover the first field and its button.
  it('is not transparent, so no screen starts behind it', () => {
    const layout = readAsset('stacks/ts-expo/overlay/src/app/_layout.tsx');
    const stacks = layout.match(/<Stack\b[^>]*>/g) ?? [];
    expect(stacks).not.toEqual([]);
    for (const stack of stacks) expect(stack).toContain('headerTransparent: false');
  });
});
