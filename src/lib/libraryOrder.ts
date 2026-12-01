// The library's order, "Recent" or "My order" (docs/DECISIONS.md, "Library: manual order"): remembered on this
// device, like Discover's switch (src/lib/discoverKind.ts). The order itself is saved on the server.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

export const LIBRARY_ORDER_STORAGE_KEY = 'livami.library.order';

export type LibraryOrder = 'recent' | 'mine';

/** The reader's choice: Recent until they pick their own order. */
export function useLibraryOrder(): [LibraryOrder, (order: LibraryOrder) => void] {
  const [order, setState] = useState<LibraryOrder | null>(null);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(LIBRARY_ORDER_STORAGE_KEY)
      .catch(() => null)
      .then((stored) => {
        // A tap that came before the read wins: it is newer than what was stored.
        if (live) setState((chosen) => chosen ?? (stored === 'mine' ? 'mine' : 'recent'));
      });
    return () => {
      live = false;
    };
  }, []);

  const setOrder = useCallback((next: LibraryOrder) => {
    setState(next);
    AsyncStorage.setItem(LIBRARY_ORDER_STORAGE_KEY, next).catch(() => {
      // Not saved: the choice still applies until the app is opened again.
    });
  }, []);

  return [order ?? 'recent', setOrder];
}
