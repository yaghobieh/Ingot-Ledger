export type Route = { page: 'overview' } | { page: 'changes' } | { page: 'change'; id: string } | { page: 'licenses' } | { page: 'reports' };

/** `#/overview`, `#/changes` (the list), `#/changes/<id>`, `#/licenses`, `#/reports`. Anything else is the overview. */
export function parseRoute(hash: string): Route {
  const [, first, second] = hash.replace(/^#/, '').split('/');
  if (first === 'changes') return second ? { page: 'change', id: decodeURIComponent(second) } : { page: 'changes' };
  if (first === 'licenses') return { page: 'licenses' };
  if (first === 'reports') return { page: 'reports' };
  return { page: 'overview' };
}
