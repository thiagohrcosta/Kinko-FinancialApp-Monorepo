import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

// GET /api/v1/accounts/balance: the same endpoint the web dashboard uses.
// `balance` comes as a decimal string ("180.0"); income/expenses cover the last 30 days.
type UserBalanceResponse = {
  account_uuid: string;
  balance: string | number;
  income: number;
  expenses: number;
  period: string;
};

export default async function getUserBalance(): Promise<UserBalanceResponse> {
  const token = await AsyncStorage.getItem('authToken');

  if (!token) {
    throw new Error('No authentication token found');
  }

  const response = await axios.get<UserBalanceResponse>(`${API_BASE_URL}/api/v1/accounts/balance`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return response.data;
}
