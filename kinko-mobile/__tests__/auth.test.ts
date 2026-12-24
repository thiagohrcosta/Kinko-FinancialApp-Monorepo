import axios, { AxiosError, AxiosHeaders } from 'axios';

import { authService } from '@/services/auth';

function loginError(status: number, error: unknown) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, { status, statusText: '', headers: {}, config, data: { error } });
}

beforeEach(() => jest.restoreAllMocks());

describe('login errors', () => {
  it('shows a blocked login as text', async () => {
    const message = 'Your access to Kinko is blocked. Contact support.';
    jest.spyOn(axios, 'post').mockRejectedValue(loginError(403, { type: 'permission_error', code: 'access_blocked', message, param: null }));

    await expect(authService.login('a@b.com', 'secret')).rejects.toThrow(message);
  });

  it('still shows the plain text errors', async () => {
    jest.spyOn(axios, 'post').mockRejectedValue(loginError(401, 'Invalid email or password'));

    await expect(authService.login('a@b.com', 'wrong')).rejects.toThrow('Invalid email or password');
  });
});
