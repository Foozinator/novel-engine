import type { PushChannel } from '@domain/channels';
import type { EventSink } from '../main/host';

/** One connected browser socket, as far as the registry cares. */
export interface ClientSocket {
  /** The login session it belongs to. */
  readonly sessionKey: string;
  readonly isOpen: boolean;
  /** Whether the page reported itself as visible. */
  visible: boolean;
  send(frame: object): void;
  /** Close the connection. */
  close(): void;
}

/**
 * Every open socket (#73). Push events go to all of them, as they do to every
 * window on the desktop, so a reconnecting page's fresh listener sees live
 * events. It is also the `EventSink` for `composeApp`.
 */
export class ClientRegistry implements EventSink {
  private readonly clients = new Set<ClientSocket>();

  add(client: ClientSocket): void {
    this.clients.add(client);
  }

  remove(client: ClientSocket): void {
    this.clients.delete(client);
  }

  /** Close every socket of a session, e.g. on sign-out. They are removed as their `close` events arrive. */
  closeSession(sessionKey: string): number {
    let closed = 0;
    for (const c of [...this.clients]) {
      if (c.sessionKey !== sessionKey) continue;
      try {
        c.close();
      } catch {
        // Already closing.
      }
      this.clients.delete(c);
      closed++;
    }
    return closed;
  }

  forSession(sessionKey: string): ClientSocket[] {
    return [...this.clients].filter((c) => c.sessionKey === sessionKey && c.isOpen);
  }

  broadcast(channel: PushChannel, ...args: unknown[]): void {
    this.sendAll({ t: 'event', ch: channel, args });
  }

  /** An OS-notification stand-in; the page decides how to show it. */
  notify(title: string, body: string): void {
    this.sendAll({ t: 'notify', title, body });
  }

  /** True when at least one page says it is on screen. Notifications are then pointless. */
  anyVisible(): boolean {
    return [...this.clients].some((c) => c.isOpen && c.visible);
  }

  get size(): number {
    return this.clients.size;
  }

  private sendAll(frame: object): void {
    for (const c of this.clients) {
      if (!c.isOpen) continue;
      try {
        c.send(frame);
      } catch {
        // Socket closing — skip.
      }
    }
  }
}
