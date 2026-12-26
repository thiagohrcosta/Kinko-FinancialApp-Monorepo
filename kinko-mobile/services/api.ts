import AsyncStorage from '@react-native-async-storage/async-storage';
import axios, { isAxiosError } from 'axios';

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/$/, '');

export const TOKEN_KEY = 'authToken';
export const USER_KEY = 'authUser';

const OFFLINE = 'Could not reach the server. Check your connection.';
const SESSION_EXPIRED = 'Your session has expired. Please log in again.';
const ACCESS_BLOCKED = 'Your access to Kinko is blocked. Contact support to get it back.';

/** A message written for the customer. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
    public code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type SessionListener = (reason: string) => void;
let onSessionEnded: SessionListener = () => {};

/** Called when Rails stops accepting the token: expired, or the login was blocked. */
export function listenToSessionEnd(listener: SessionListener) {
  onSessionEnded = listener;
}

const http = axios.create({ baseURL: `${API_BASE_URL}/api/v1`, timeout: 10_000 });

type Options = {
  params?: Record<string, string>;
  /** Our words for an error code of the API. Codes are stable; its messages are not matched on. */
  messages?: Record<string, string>;
  /** Shown for anything else. */
  fallback: string;
  /** Shown when no answer came. A payment may have gone through. */
  offline?: string;
};

function toApiError(error: unknown, { messages = {}, fallback, offline = OFFLINE }: Options) {
  if (!isAxiosError(error)) return new ApiError(fallback);
  if (!error.response) return new ApiError(offline);
  const { status, data } = error.response;
  const code: unknown = data?.error?.code;
  return typeof code === 'string' ? new ApiError(messages[code] ?? fallback, status, code) : new ApiError(fallback, status);
}

/** Every call of the signed-in customer. Throws only ApiError. */
async function call<T>(method: 'get' | 'post' | 'patch', url: string, body: unknown, options: Options): Promise<T> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) throw new ApiError(SESSION_EXPIRED, 401);
  try {
    const response = await http.request<T>({ method, url, data: body, params: options.params, headers: { Authorization: `Bearer ${token}` } });
    return response.data;
  } catch (error) {
    const failure = toApiError(error, options);
    const reason = failure.status === 401 ? SESSION_EXPIRED : failure.code === 'access_blocked' ? ACCESS_BLOCKED : null;
    if (!reason) throw failure;
    // A late answer to an old session must not end the new one.
    if ((await AsyncStorage.getItem(TOKEN_KEY)) === token) onSessionEnded(reason);
    throw new ApiError(reason, failure.status, failure.code);
  }
}

export const get = <T>(url: string, options: Options) => call<T>('get', url, undefined, options);
export const post = <T>(url: string, body: unknown, options: Options) => call<T>('post', url, body, options);
export const patch = <T>(url: string, body: unknown, options: Options) => call<T>('patch', url, body, options);
/** Without a session: only the login. */
export const publicPost = <T>(url: string, body: unknown) => http.post<T>(url, body).then((response) => response.data);
