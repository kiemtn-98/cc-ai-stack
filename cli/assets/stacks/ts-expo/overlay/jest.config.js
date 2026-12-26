__MOBILE_JEST_REQUIRE__module.exports = {
  preset: 'jest-expo',
  // The first test of a file compiles React Native cold, which can take longer than the default 5 s on a slow machine.
  testTimeout: 20000,
  // Everything you write is measured, except the route files under src/app.
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/app/**'],
  coverageThreshold: { global: { lines: __COVERAGE__, statements: __COVERAGE__, branches: __COVERAGE_BRANCHES__, functions: __COVERAGE_BRANCHES__ } },__MOBILE_JEST__
};
