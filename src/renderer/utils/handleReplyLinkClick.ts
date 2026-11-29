import type { MouseEvent } from 'react';
import { openReference } from './openReference';
import { refFromElement } from './replyLinks';

/** Click handler for a rendered reply: opens the pane for a reference link. */
export function handleReplyLinkClick(event: MouseEvent<HTMLElement>): void {
  const ref = refFromElement(event.target instanceof Element ? event.target : null);
  if (!ref) return;
  event.preventDefault();
  void openReference(ref);
}
