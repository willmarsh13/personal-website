import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';

const watchers = new Set<() => void>();
const tell = () => watchers.forEach((w) => w());
const watch = (w: () => void) => {
  if (!watchers.size) { addEventListener('popstate', tell); addEventListener('hashchange', tell); }
  watchers.add(w);
  return () => {
    watchers.delete(w);
    if (!watchers.size) { removeEventListener('popstate', tell); removeEventListener('hashchange', tell); }
  };
};

/** The address, as a string so that React can tell when it changes. */
export const useAddress = () => useSyncExternalStore(watch, () => location.pathname + location.search + location.hash);

export function navigate(to: string, replace = false) {
  if (to === location.pathname + location.search + location.hash) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  tell();
}

/** A real link, so it can be opened in a new tab, that moves between pages without a reload. */
export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const click = (e: MouseEvent) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
  };
  return <a href={to} className={className} onClick={click}>{children}</a>;
}
