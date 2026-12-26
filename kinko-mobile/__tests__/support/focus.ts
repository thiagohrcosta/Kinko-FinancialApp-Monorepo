import { act } from '@testing-library/react-native';
import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

const visits = new Set<() => void>();

/** expo-router's useFocusEffect: runs when the screen appears, and on every return to it. */
export function useFocusEffect(effect: () => () => void) {
  useEffect(() => {
    let leave = effect();
    const visit = () => {
      leave();
      leave = effect();
    };
    visits.add(visit);
    return () => {
      visits.delete(visit);
      leave();
    };
  }, [effect]);
}

export const comeBack = () => act(async () => visits.forEach((visit) => visit()));

export const router = { push: jest.fn() };
export const params = { id: 'l1' };

/** Sends the app to the background or brings it back. Call watchApp() before rendering. */
const apps = new Set<(state: AppStateStatus) => void>();
export function watchApp() {
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    apps.add(listener as (state: AppStateStatus) => void);
    return { remove: () => apps.delete(listener as (state: AppStateStatus) => void) } as never;
  });
}
export const changeApp = (state: AppStateStatus) => act(async () => apps.forEach((listener) => listener(state)));
