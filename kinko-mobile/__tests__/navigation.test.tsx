import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import Index from '@/app/index';
import RootLayout from '@/app/_layout';
import TabLayout from '@/app/(tabs)/_layout';
import { HapticTab } from '@/components/haptic-tab';
import { IconSymbol as IosIcon } from '@/components/ui/icon-symbol.ios';

const mockAuth = { isLoading: false, isAuthenticated: true };
let mockFonts = true;
jest.mock('@/context/auth-context', () => ({ useAuth: () => mockAuth, AuthProvider: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/components/card-authorization-prompt', () => {
  const { Text } = jest.requireActual('react-native');
  return { CardAuthorizationPrompt: () => <Text>prompt</Text> };
});
jest.mock('@expo/vector-icons/MaterialIcons', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ name }: { name?: string }) => <Text>{`icon:${name}`}</Text>;
});
jest.mock('@expo-google-fonts/roboto', () => ({ useFonts: () => [mockFonts] }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@react-navigation/elements', () => ({ PlatformPressable: jest.requireActual('react-native').Pressable }));
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  const group = () => {
    const Group = ({ children }: { children: React.ReactNode }) => children;
    Group.Protected = ({ guard, children }: { guard: boolean; children: React.ReactNode }) => (guard ? children : null);
    Group.Screen = ({ name, options }: { name: string; options: { title?: string; tabBarIcon?: (p: { color: string }) => React.ReactNode } }) => (
      <>
        <Text>{options.title ?? name}</Text>
        {options.tabBarIcon?.({ color: 'red' })}
      </>
    );
    return Group;
  };
  return { Stack: group(), Tabs: group(), Redirect: ({ href }: { href: string }) => <Text>{href}</Text> };
});

beforeEach(() => {
  mockAuth.isLoading = false;
  mockAuth.isAuthenticated = true;
  mockFonts = true;
});

it('opens the account only with a session', () => {
  const { rerender } = render(<RootLayout />);
  expect(screen.getByText('(tabs)')).toBeTruthy();
  expect(screen.getByText('prompt')).toBeTruthy();
  mockAuth.isAuthenticated = false;
  rerender(<RootLayout />);
  expect(screen.getByText('login')).toBeTruthy();
  expect(screen.queryByText('Loan')).toBeNull();
  expect(screen.queryByText('prompt')).toBeNull();
});

it.each([() => (mockFonts = false), () => (mockAuth.isLoading = true)])('waits for the fonts and the session (%#)', (notReady) => {
  notReady();
  render(<RootLayout />);
  expect(screen.queryByText('(tabs)')).toBeNull();
});

it('starts at the right place', () => {
  const { rerender } = render(<Index />);
  expect(screen.getByText('/(tabs)')).toBeTruthy();
  mockAuth.isAuthenticated = false;
  rerender(<Index />);
  expect(screen.getByText('/login')).toBeTruthy();
});

it('has only tabs that work', () => {
  render(<TabLayout />);
  for (const title of ['Home', 'Pay', 'Loans', 'Statement']) expect(screen.getByText(title)).toBeTruthy();
});

it('gives a soft feedback, only on iOS', () => {
  const pressed = jest.fn();
  const { rerender } = render(<HapticTab testID="tab" onPressIn={pressed}>{null}</HapticTab>);
  const system = jest.replaceProperty(Platform, 'OS', 'ios');
  fireEvent(screen.getByTestId('tab'), 'pressIn');
  system.replaceValue('android');
  fireEvent(screen.getByTestId('tab'), 'pressIn');
  expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  expect(pressed).toHaveBeenCalledTimes(2);
  rerender(<HapticTab testID="tab">{null}</HapticTab>);
  fireEvent(screen.getByTestId('tab'), 'pressIn');
  system.restore();
});

it('has an icon on Android and the web for every one on iOS', () => {
  const { IconSymbol } = jest.requireActual('../components/ui/icon-symbol.tsx');
  const icons = { 'house.fill': 'home', qrcode: 'qr-code-2', 'banknote.fill': 'payments', 'doc.text.fill': 'receipt-long' };
  for (const [ios, material] of Object.entries(icons)) {
    render(<IconSymbol name={ios} color="red" />);
    expect(screen.getByText(`icon:${material}`)).toBeTruthy();
  }
  render(<IosIcon name="house.fill" color="red" />);
});
