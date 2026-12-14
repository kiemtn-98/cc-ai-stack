__MOBILE_JEST_REQUIRE__module.exports = {
  preset: 'jest-expo',
  // The first test of a file compiles React Native cold, which can take longer than the default 5 s on a slow machine.
  testTimeout: 20000,
  collectCoverageFrom: ['src/items/**/*.{ts,tsx}', 'src/config.ts'],
  coverageThreshold: { global: { lines: __COVERAGE__, statements: __COVERAGE__ } },__MOBILE_JEST__
};
