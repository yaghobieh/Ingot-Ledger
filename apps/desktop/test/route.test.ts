import { describe, expect, it } from 'vitest';
import { parseRoute } from '../src/renderer/route';

describe('parseRoute', () => {
  it.each([
    ['', { page: 'overview' }],
    ['#/overview', { page: 'overview' }],
    ['#/whatever', { page: 'overview' }],
    ['#/changes', { page: 'changes' }],
    ['#/changes/c412', { page: 'change', id: 'c412' }],
    ['#/changes/a%20b', { page: 'change', id: 'a b' }],
    ['#/licenses', { page: 'licenses' }],
    ['#/reports', { page: 'reports' }],
  ])('%s', (hash, route) => expect(parseRoute(hash)).toEqual(route));
});
