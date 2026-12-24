import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

export interface LoginResponse {
  token: string;
  user: {
    id: number;
    email: string;
    full_name: string;
  };
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
}

const TOKEN_KEY = 'authToken';
const USER_KEY = 'authUser';

export const authService = {
  async login(email: string, password: string): Promise<LoginResponse> {
    try {
      const response = await axios.post<LoginResponse>(
        `${API_BASE_URL}/api/v1/auth/login`,
        { email: email.trim().toLowerCase(), password },
        { timeout: 10000 }
      );

      const { token, user } = response.data;

      await AsyncStorage.setItem(TOKEN_KEY, token);
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));

      return { token, user };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNABORTED') {
          throw new Error('Login request timed out. Check your connection to the server.');
        }
        if (!error.response) {
          throw new Error('Could not reach the server. Check your connection.');
        }
        // { error: "text" }, or { error: { code, message } } when the login is blocked.
        const failure = error.response?.data?.error;
        throw new Error((typeof failure === 'string' ? failure : failure?.message) || 'Login failed');
      }
      throw error;
    }
  },

  async getToken(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },

  async getUser(): Promise<AuthUser | null> {
    try {
      const user = await AsyncStorage.getItem(USER_KEY);
      return user ? JSON.parse(user) : null;
    } catch {
      return null;
    }
  },

  async logout(): Promise<void> {
    try {
      await AsyncStorage.removeItem(TOKEN_KEY);
      await AsyncStorage.removeItem(USER_KEY);
    } catch {
      // Ignore errors
    }
  },

  async isAuthenticated(): Promise<boolean> {
    const token = await this.getToken();
    return !!token;
  },
};