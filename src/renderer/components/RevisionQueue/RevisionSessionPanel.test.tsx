import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { screen, fireEvent, waitFor, act } from '@testing-library/react';
import { RevisionSessionPanel } from './RevisionSessionPanel';
import { useRevisionQueueEvents } from '../../hooks/useRevisionQueueEvents';
import { useRevisionQueueStore } from '../../stores/revisionQueueStore';
import { useBookStore } from '../../stores/bookStore';
import { useCliActivityStore } from '../../stores/cliActivityStore';
import { renderApp, type StoreSeed } from '../../../test/renderWithState';
import { resetStoresBeforeEach } from '../../../test/resetStores';
import {
  makeMessage,
  makeRevisionPlan,
  makeRevisionSession,
} from '../../../test/novelEngineMock';

resetStoresBeforeEach(useRevisionQueueStore, useBookStore, useCliActivityStore);

beforeAll(() => {
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => undefined;
  }
  if (typeof IntersectionObserver === 'undefined') {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
  }
});

afterEach(() => {
  useCliActivityStore.getState().destroyListener();
});

function seedPanel(extra: Record<string, unknown> = {}): StoreSeed {
  const session = makeRevisionSession({ id: 's1', title: 'Fix pacing' });
  return [
    [
      useRevisionQueueStore,
      {
        plan: makeRevisionPlan({ sessions: [session] }),
        planId: 'plan-1',
        viewingSessionId: 's1',
        ...extra,
      },
    ],
    [useBookStore, { activeSlug: 'test-book' }],
  ];
}

describe('RevisionSessionPanel', () => {
  it('shows the session header, collapsible prompt, and Run Session for pending sessions', () => {
    renderApp(<RevisionSessionPanel />, { stores: seedPanel() });

    expect(screen.getByText('Session 1: Fix pacing')).toBeInTheDocument();
    expect(screen.getByText('View session prompt')).toBeInTheDocument();
    expect(screen.getByText('Session prompt text')).toBeInTheDocument();
    expect(screen.getByText('Click "Run Session" to start')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run Session' })).toBeInTheDocument();
  });

  it('the session prompt card is capped by viewport height, not a fixed 11 lines (#193)', () => {
    renderApp(<RevisionSessionPanel />, { stores: seedPanel() });

    const prompt = screen.getByText('Session prompt text');
    expect(prompt.className).toContain('max-h-[60vh]');
    expect(prompt.className).toContain('overflow-y-auto');
    expect(prompt.className).not.toContain('max-h-48');
  });

  it('Run Session starts the viewed session', async () => {
    const { bridge } = renderApp(<RevisionSessionPanel />, { stores: seedPanel() });

    fireEvent.click(screen.getByRole('button', { name: 'Run Session' }));

    await waitFor(() =>
      expect(bridge.revision.runSession).toHaveBeenCalledWith('plan-1', 's1'),
    );
  });

  it('an interrupted session offers Resume, not Run Session, and resumes in place (#192)', async () => {
    const session = makeRevisionSession({ id: 's1', title: 'Fix pacing', status: 'interrupted', conversationId: 'conv-1' });
    const { bridge } = renderApp(<RevisionSessionPanel />, {
      stores: [
        [useRevisionQueueStore, { plan: makeRevisionPlan({ sessions: [session] }), planId: 'plan-1', viewingSessionId: 's1' }],
        [useBookStore, { activeSlug: 'test-book' }],
      ],
    });

    expect(screen.queryByRole('button', { name: 'Run Session' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start Over' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Resume Session' }));

    await waitFor(() => expect(bridge.revision.resumeSession).toHaveBeenCalledWith('plan-1', 's1'));
    expect(bridge.revision.runSession).not.toHaveBeenCalled();
  });

  it('renders loaded panel messages', () => {
    renderApp(<RevisionSessionPanel />, {
      stores: seedPanel({
        panelMessages: [
          makeMessage({ id: 'm1', role: 'user', content: 'Start session' }),
          makeMessage({ id: 'm2', role: 'assistant', content: 'Working on chapter five' }),
        ],
      }),
    });

    expect(screen.getByText('Start session')).toBeInTheDocument();
    expect(screen.getByText('Working on chapter five')).toBeInTheDocument();
  });

  it('a gate shows approval controls that answer through the bridge', async () => {
    const { bridge } = renderApp(<RevisionSessionPanel />, {
      stores: seedPanel({ gateSessionId: 's1', gateText: 'Proceed?', gateKind: 'confirm' }),
    });

    expect(screen.getByText('Verity is waiting for your approval')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(bridge.revision.respondToGate).toHaveBeenCalledWith(
        'plan-1',
        's1',
        'approve',
        undefined,
      ),
    );
  });

  it('sends gate feedback text as a reply action', async () => {
    const { bridge } = renderApp(<RevisionSessionPanel />, {
      stores: seedPanel({ gateSessionId: 's1', gateText: 'Proceed?', gateKind: 'confirm' }),
    });

    const textarea = screen.getByPlaceholderText('Send feedback to Verity...');
    fireEvent.change(textarea, { target: { value: 'Change the opening' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    await waitFor(() =>
      expect(bridge.revision.respondToGate).toHaveBeenCalledWith(
        'plan-1',
        's1',
        'reply',
        'Change the opening',
      ),
    );
  });

  it('a choice gate hides quick approvals and asks for a typed answer', () => {
    renderApp(<RevisionSessionPanel />, {
      stores: seedPanel({ gateSessionId: 's1', gateText: 'A) cut\nB) keep\n\nWhich?', gateKind: 'choice' }),
    });

    expect(screen.getByText('Verity is asking you to choose — answer below')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve All' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Type your answer…')).toBeInTheDocument();
  });

  it('Mark Complete answers the gate with the complete action', async () => {
    const { bridge } = renderApp(<RevisionSessionPanel />, {
      stores: seedPanel({ gateSessionId: 's1', gateText: 'Proceed?', gateKind: 'confirm' }),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mark Complete' }));
    await waitFor(() =>
      expect(bridge.revision.respondToGate).toHaveBeenCalledWith('plan-1', 's1', 'complete', undefined),
    );
  });

  it('streams live response text for the active session', () => {
    renderApp(<RevisionSessionPanel />, {
      stores: seedPanel({ activeSessionId: 's1', streamingResponse: 'Rewriting scene two' }),
    });

    expect(screen.getByText('Rewriting scene two')).toBeInTheDocument();
  });

  it.each([
    ['without thinking', ''],
    ['with thinking', 'Weighing the pacing'],
  ])('shows the reply once at a gate, %s, and streams the next one (#197)', async (_name, thinking) => {
    function PanelWithEvents() {
      useRevisionQueueEvents();
      return <RevisionSessionPanel />;
    }
    const session = makeRevisionSession({ id: 's1', status: 'running', conversationId: 'conv-1' });
    const { bridge } = renderApp(<PanelWithEvents />, {
      stores: [
        [useRevisionQueueStore, { plan: makeRevisionPlan({ sessions: [session] }), planId: 'plan-1', viewingSessionId: 's1', activeSessionId: 's1' }],
        [useBookStore, { activeSlug: 'test-book' }],
      ],
    });
    bridge.chat.getMessages.mockResolvedValue([
      makeMessage({ id: 'm1', role: 'assistant', content: 'Shall I proceed?', thinking }),
    ]);

    act(() => {
      if (thinking) bridge.emit('revision:event', { type: 'session:thinking', sessionId: 's1', text: thinking });
      bridge.emit('revision:event', { type: 'session:chunk', sessionId: 's1', text: 'Shall I proceed?' });
    });
    await act(async () => {
      bridge.emit('revision:event', { type: 'session:gate', sessionId: 's1', gateText: 'Proceed?', gateKind: 'confirm' });
    });

    expect(bridge.chat.getMessages).toHaveBeenCalledWith('conv-1');
    expect(screen.getAllByText('Shall I proceed?')).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: /thinking/i })).toHaveLength(thinking ? 1 : 0);
    expect(screen.queryByText('Verity is working...')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    });
    act(() => {
      bridge.emit('revision:event', { type: 'session:chunk', sessionId: 's1', text: 'Rewriting scene two' });
    });

    expect(screen.getByText('Rewriting scene two')).toBeInTheDocument();
  });

  it('shows the CLI activity feed for the rev-tagged call', () => {
    renderApp(<RevisionSessionPanel />, { stores: seedPanel() });
    // The IPC layer tags revision stream events with callId `rev:${sessionId}`
    act(() => {
      useCliActivityStore.getState().handleStreamEvent({
        type: 'callStart',
        agentName: 'Verity',
        model: 'test-model',
        bookSlug: 'test-book',
        callId: 'rev:s1',
        conversationId: 'conv-1',
      });
      useCliActivityStore.getState().handleStreamEvent({
        type: 'status',
        message: 'Reading draft.md',
        callId: 'rev:s1',
      });
    });

    expect(screen.getByText('CLI Activity')).toBeInTheDocument();
    expect(screen.getByText('Reading draft.md')).toBeInTheDocument();
  });

  it('renders the verification chat panel for the __verification__ pseudo-session', () => {
    renderApp(<RevisionSessionPanel />, {
      stores: seedPanel({
        viewingSessionId: '__verification__',
        verificationConversationId: 'conv-v',
        panelMessages: [],
      }),
    });

    expect(screen.getByText('Verification')).toBeInTheDocument();
    expect(
      screen.getByText('Send a message to start the verification chat with Verity'),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('Chat with Verity about the revisions...'),
    ).toBeInTheDocument();
  });
});
