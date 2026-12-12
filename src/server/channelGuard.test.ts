import { describe, it, expect } from 'vitest';
import { createGuard, GuardError } from './channelGuard';

const guard = createGuard({ uploadsDir: '/state/uploads', importDir: null, allowWebFetch: false });

describe('channel guard: server paths', () => {
  it.each(['books:getAbsolutePath', 'books:getCoverImagePath', 'shell:openPath'])(
    'refuses %s, which would reveal or act on a server path',
    (channel) => {
      expect(() => guard(channel, ['a-book', 'dist'])).toThrow(GuardError);
    },
  );

  it('still allows the cover asset route data calls', () => {
    expect(guard('books:getMeta', ['a-book'])).toEqual({ allow: true, args: ['a-book'] });
  });
});
