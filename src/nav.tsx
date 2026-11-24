import { createContext, useContext } from 'react';
import type { CategoryId, FileQuery } from './native/SpaciStorage';

export type TabId = 'storage' | 'files' | 'apps';

export type Route =
  | { name: 'folder'; path: string }
  | { name: 'category'; category: CategoryId | 'all' }
  | { name: 'files'; title: string; subtitle?: string; query: FileQuery };

export type Nav = {
  push(route: Route): void;
  pop(): void;
  goTab(tab: TabId): void;
};

export const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const n = useContext(NavContext);
  if (!n) {
    throw new Error('useNav must be used inside NavContext');
  }
  return n;
}
