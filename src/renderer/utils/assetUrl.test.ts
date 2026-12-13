import { afterEach, describe, expect, it } from 'vitest';
import { DESKTOP_RUNTIME } from '../runtime';
import { coverUrl } from './assetUrl';

afterEach(() => {
  delete window.__spurRuntime;
});

describe('coverUrl', () => {
  it('uses the novel-asset protocol on desktop', () => {
    expect(coverUrl('my-book')).toBe('novel-asset://cover/my-book');
    expect(coverUrl('my-book', 7)).toBe('novel-asset://cover/my-book?t=7');
  });

  it('uses the HTTP route in the browser', () => {
    window.__spurRuntime = { ...DESKTOP_RUNTIME, kind: 'browser' };
    expect(coverUrl('my-book')).toBe('/asset/cover/my-book');
    expect(coverUrl('a b', 7)).toBe('/asset/cover/a%20b?t=7');
  });
});
