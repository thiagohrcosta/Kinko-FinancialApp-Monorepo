/* global jest, beforeEach, afterEach */
// The native modules do not exist under Jest.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons/MaterialIcons', () => () => null);
jest.mock('expo-router', () => {
  const { useFocusEffect, router, params } = require('./__tests__/support/focus');
  return { useFocusEffect, useRouter: () => router, useLocalSearchParams: () => params };
});
jest.mock('expo-image', () => ({ Image: () => null }));

// Every request of the app reaches this fake of Rails, never the network.
require('axios').defaults.adapter = (config) => require('./__tests__/support/rails').answer(config);

beforeEach(async () => {
  require('./__tests__/support/rails').resetRails();
  const storage = require('@react-native-async-storage/async-storage');
  await storage.clear();
  await storage.setItem('authToken', 'jwt-123');
});

afterEach(() => jest.clearAllMocks());
