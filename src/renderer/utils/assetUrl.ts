import { isBrowserRuntime } from '../runtime';

/**
 * Every link to a file the app serves goes through here (#73), so the desktop
 * (`novel-asset://`) and the browser (`/asset/...`) differ in one place. #100
 * adds book images next to `coverUrl`.
 */
export function coverUrl(slug: string, cacheBust?: string | number): string {
  const base = isBrowserRuntime()
    ? `/asset/cover/${encodeURIComponent(slug)}`
    : `novel-asset://cover/${slug}`;
  return cacheBust === undefined ? base : `${base}?t=${cacheBust}`;
}
