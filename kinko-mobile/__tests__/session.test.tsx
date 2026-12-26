import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import LoginScreen from '@/app/login';
import Header from '@/components/header';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { getUserBalance } from '@/services/get-user-balance';
import { calls, failure, rails } from './support/rails';

const user = { id: 1, email: 'ana@kinko.test', full_name: 'Ana' };

function App() {
  const { isLoading, isAuthenticated } = useAuth();
  if (isLoading) return <Text>Loading</Text>;
  return isAuthenticated ? <Header /> : <LoginScreen />;
}

const open = () => render(<AuthProvider><App /></AuthProvider>);
const signIn = () => AsyncStorage.setItem('authUser', JSON.stringify(user));

it('logs in, and shows the error on the screen when it fails', async () => {
  open();
  fireEvent.press(await screen.findByRole('button', { name: 'Log In' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Please enter both email and password.');
  expect(calls).toEqual([]);

  fireEvent.changeText(screen.getByLabelText('Email'), 'ana@kinko.test');
  fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
  rails({ 'POST /auth/login': { status: 401, body: { error: 'Invalid email or password' } } });
  fireEvent(screen.getByLabelText('Password'), 'submitEditing');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password'));

  rails({ 'POST /auth/login': { token: 'new', user } });
  fireEvent.press(screen.getByRole('button', { name: 'Log In' }));
  expect(await screen.findByLabelText('Log out')).toBeTruthy();
});

it('logs out and forgets the session on this device', async () => {
  await signIn();
  open();
  fireEvent.press(await screen.findByLabelText('Log out'));
  expect(await screen.findByLabelText('Password')).toBeTruthy();
  expect(await AsyncStorage.getItem('authToken')).toBeNull();
});

it.each([
  [failure(401, 'unauthorized'), 'Your session has expired. Please log in again.'],
  [failure(403, 'access_blocked'), 'Your access to Kinko is blocked. Contact support to get it back.'],
])('goes back to the login, saying why, when Rails refuses the token (%#)', async (reply, reason) => {
  await signIn();
  open();
  await screen.findByLabelText('Log out');
  rails({ 'GET /accounts/balance': reply });
  await act(() => expect(getUserBalance()).rejects.toThrow(reason));
  expect(await screen.findByRole('alert')).toHaveTextContent(reason);
});

it('ignores a late refusal of an older session', async () => {
  await signIn();
  open();
  await screen.findByLabelText('Log out');
  rails({
    'GET /accounts/balance': async () => {
      await AsyncStorage.setItem('authToken', 'newer');
      return failure(401, 'unauthorized');
    },
  });
  await act(() => expect(getUserBalance()).rejects.toThrow('expired'));
  expect(screen.getByLabelText('Log out')).toBeTruthy();
});

it('needs its provider', () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => render(<App />)).toThrow('useAuth must be used within AuthProvider');
  jest.restoreAllMocks();
});
