import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

/**
 * Runs when the screen appears, every time the person comes back to it, and when
 * the app comes back from the background with it open. `effect` must be stable.
 */
export function useOnReturn(effect: () => void) {
  useFocusEffect(
    useCallback(() => {
      effect();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') effect();
      });
      return () => subscription.remove();
    }, [effect])
  );
}
