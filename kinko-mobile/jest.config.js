const preset = require('jest-expo/jest-preset');

// Node can't run import() inside Jest. Only here: the app keeps the real one, which splits the web bundle.
const SOURCE = '\\.[jt]sx?$';
const [transformer, options] = preset.transform[SOURCE];

module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/__tests__/**/*.test.ts?(x)'],
  setupFiles: ['./node_modules/react-native-gesture-handler/jestSetup.js'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  // The first render of a screen loads all of React Native, which is slow on a busy machine.
  testTimeout: 20_000,
  transform: { ...preset.transform, [SOURCE]: [transformer, { ...options, plugins: ['dynamic-import-node'] }] },
  // d3 is published only as ES modules, which Jest doesn't load.
  moduleNameMapper: { '^(d3-[a-z-]+|internmap)$': '<rootDir>/node_modules/$1/dist/$1.min.js' },
  collectCoverageFrom: ['{app,components,context,hooks,services,utils}/**/*.{ts,tsx}'],
  coverageThreshold: { global: { lines: 100, functions: 100, statements: 100, branches: 100 } },
};
