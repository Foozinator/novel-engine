import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import type { TextareaHTMLAttributes } from 'react';

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows' | 'value'> & {
  value: string;
  /** Height when empty, in text lines. */
  minLines?: number;
  /** Height at which the box stops growing and scrolls, in text lines. */
  maxLines?: number;
};

const FALLBACK_LINE_HEIGHT = 20;

// useLayoutEffect avoids a one-frame flash at the old height; it warns during SSR only.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * A textarea that starts `minLines` tall, grows with its content up to
 * `maxLines`, and scrolls past that. Used for reply boxes where a couple of
 * lines is too tight to write in.
 */
export const AutoGrowTextarea = forwardRef<HTMLTextAreaElement, Props>(function AutoGrowTextarea(
  { value, minLines = 5, maxLines = 14, ...rest },
  ref,
) {
  const inner = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => inner.current as HTMLTextAreaElement);

  useIsomorphicLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const lineHeight = parseFloat(cs.lineHeight) || FALLBACK_LINE_HEIGHT;
    // Border-box sizing: height covers padding and borders, scrollHeight only padding.
    const padding = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    const min = minLines * lineHeight + padding + border;
    const max = maxLines * lineHeight + padding + border;

    el.style.height = 'auto';
    const wanted = el.scrollHeight + border;
    el.style.height = `${Math.min(Math.max(wanted, min), max)}px`;
    el.style.overflowY = wanted > max ? 'auto' : 'hidden';
  }, [value, minLines, maxLines]);

  return <textarea ref={inner} value={value} rows={minLines} {...rest} />;
});
