// Which kind Home shows first (PO, 4 Dec 2026): by default the one read most recently (PO, 20 Nov 2026); a reader can
// pin books or fics on top. Remembered on this device, like the library's order (src/lib/libraryOrder.ts).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import type { StoryKind } from './types';

export const HOME_FIRST_STORAGE_KEY = 'livami.home.first';

export type HomeFirst = 'recent' | StoryKind;

export function useHomeFirst(): [HomeFirst, (first: HomeFirst) => void] {
  const [first, setState] = useState<HomeFirst | null>(null);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(HOME_FIRST_STORAGE_KEY)
      .catch(() => null)
      .then((stored) => {
        if (live) setState((chosen) => chosen ?? (stored === 'book' || stored === 'fanfic' ? stored : 'recent'));
      });
    return () => {
      live = false;
    };
  }, []);

  const setFirst = useCallback((next: HomeFirst) => {
    setState(next);
    AsyncStorage.setItem(HOME_FIRST_STORAGE_KEY, next).catch(() => {
      // Not saved: the choice still applies until the app is opened again.
    });
  }, []);

  return [first ?? 'recent', setFirst];
}
