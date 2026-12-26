import AsyncStorage from '@react-native-async-storage/async-storage';
import { isAxiosError } from 'axios';

import { publicPost, TOKEN_KEY, USER_KEY } from './api';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
}

export interface Session {
  token: string;
  user: AuthUser;
}

function loginMessage(error: unknown) {
  if (!isAxiosError(error)) return 'Login failed';
  if (error.code === 'ECONNABORTED') return 'Login request timed out. Check your connection to the server.';
  if (!error.response) return 'Could not reach the server. Check your connection.';
  // { error: "text" }, or { error: { code, message } } when the login is blocked.
  const failure = error.response.data?.error;
  return (typeof failure === 'string' ? failure : failure?.message) || 'Login failed';
}

export const authService = {
  async login(email: string, password: string): Promise<Session> {
    let session: Session;
    try {
      session = await publicPost<Session>('/auth/login', { email: email.trim().toLowerCase(), password });
    } catch (error) {
      throw new Error(loginMessage(error));
    }
    await AsyncStorage.multiSet([
      [TOKEN_KEY, session.token],
      [USER_KEY, JSON.stringify(session.user)],
    ]);
    return session;
  },

  /** The session kept on this device, or null. */
  async restore(): Promise<Session | null> {
    try {
      const [[, token], [, user]] = await AsyncStorage.multiGet([TOKEN_KEY, USER_KEY]);
      return token && user ? { token, user: JSON.parse(user) } : null;
    } catch {
      return null;
    }
  },

  logout: () => AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]),
};
