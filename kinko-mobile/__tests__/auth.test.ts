import AsyncStorage from '@react-native-async-storage/async-storage';

import { authService } from '@/services/auth';
import { decideAuthorization, getPendingAuthorization } from '@/services/card-authorizations';
import { calls, failure, offline, rails, sent } from './support/rails';

const LOGIN = 'POST /auth/login';
const user = { id: 1, email: 'a@b.com', full_name: 'Ana' };

describe('login', () => {
  it('sends a clean email and keeps the session', async () => {
    rails({ [LOGIN]: { token: 'new', user } });
    await authService.login(' A@B.com ', 'secret');
    expect(sent(LOGIN)).toEqual([{ email: 'a@b.com', password: 'secret' }]);
    expect(await authService.restore()).toEqual({ token: 'new', user });
    await authService.logout();
    expect(await authService.restore()).toBeNull();
  });

  it.each([
    [{ status: 403, body: { error: { code: 'access_blocked', message: 'Your access to Kinko is blocked. Contact support.' } } }, 'Your access to Kinko is blocked. Contact support.'],
    [{ status: 401, body: { error: 'Invalid email or password' } }, 'Invalid email or password'],
    [{ status: 500, body: null }, 'Login failed'],
    [offline(), 'Could not reach the server. Check your connection.'],
    [offline('ECONNABORTED'), 'Login request timed out. Check your connection to the server.'],
    [() => Promise.reject(new Error('x')), 'Login failed'],
  ])('explains a failure (%#)', async (reply, message) => {
    rails({ [LOGIN]: reply });
    await expect(authService.login('a@b.com', 'x')).rejects.toThrow(message);
  });

  it('survives a broken session on the device', async () => {
    await AsyncStorage.setItem('authUser', '{');
    expect(await authService.restore()).toBeNull();
  });
});

describe('card authorizations', () => {
  it('returns the purchase that waits, if any', async () => {
    rails({ 'GET /card_authorizations': { has_card: true, data: [{ id: 'a' }] } });
    expect(await getPendingAuthorization()).toEqual({ hasCard: true, authorization: { id: 'a' } });
    rails({ 'GET /card_authorizations': { has_card: false, data: [] } });
    expect(await getPendingAuthorization()).toEqual({ hasCard: false, authorization: null });
  });

  it('records the answer, or says why not', async () => {
    rails({ 'POST /card_authorizations/a/approve': {}, 'POST /card_authorizations/a/deny': failure(409, 'authorization_expired') });
    await decideAuthorization('a', 'approve');
    expect(calls).toHaveLength(1);
    await expect(decideAuthorization('a', 'deny')).rejects.toThrow('Time ran out.');
  });
});
