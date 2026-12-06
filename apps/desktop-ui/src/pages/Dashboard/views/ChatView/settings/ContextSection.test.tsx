/**
 * ContextSection (the General tab): the closed-by-default "Thread system
 * prompt" disclosure, the Notifications row and the text size. The thread's
 * project is not here; it lives in the thread top bar.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

const api = vi.hoisted(() => ({
  threads: {
    get: vi.fn(),
    listParticipants: vi.fn(),
    getContextUsage: vi.fn(),
  },
}));

vi.mock('@desktop/utils/api', async () => {
  const actual = await vi.importActual<typeof import('@desktop/utils/api')>('@desktop/utils/api');
  return { ...actual, threadsApi: api.threads };
});
vi.mock('@desktop/features/rich-markdown/workspace-editor/index.js', () => ({
  WorkspaceEditor: ({
    kind,
    saveMode,
    draftKey,
  }: {
    kind: string;
    saveMode?: string;
    draftKey?: string;
  }) => <div data-testid={`editor-${kind}`} data-save-mode={saveMode} data-draft-key={draftKey} />,
  EditorSaveHint: () => null,
  useEditorSaveStatus: () => ({
    status: { state: 'idle', error: null },
    onSaveStateChange: vi.fn(),
  }),
}));
vi.mock('./CompactAllAgentsPanel', () => ({ CompactAllAgentsPanel: () => null }));
// Has its own suite; mocked so its load (and any error it shows) stays out of these.
vi.mock('./ConversationLimits', () => ({ ConversationLimits: () => null }));
vi.mock('./NotificationsSection', () => ({
  NotificationsSection: ({ threadId }: { threadId: string }) => (
    <div data-testid="notifications-row" data-thread={threadId} />
  ),
}));

import { ContextSection } from './ContextSection';

const THREAD_ID = 'thread-1111111111111-aaaaaaaaa';

beforeEach(() => {
  api.threads.get.mockReset().mockImplementation(async (id: string) => ({
    id,
    threadSystemPrompt: '',
    projectId: null,
  }));
  api.threads.listParticipants.mockReset().mockResolvedValue([]);
  api.threads.getContextUsage.mockReset();
});

const promptToggle = (summary?: string) =>
  screen.findByRole('button', {
    name: summary ? `Thread system prompt, ${summary}` : /^Thread system prompt/,
  });

const openPrompt = async () => {
  const toggle = await promptToggle();
  await userEvent.click(toggle);
  return toggle;
};

describe('ContextSection thread system prompt', () => {
  it('replaces the loading hint with the error when the thread cannot load', async () => {
    api.threads.get.mockRejectedValue(new Error('thread unavailable'));
    render(<ContextSection threadId={THREAD_ID} />);
    await openPrompt();

    await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
    expect(screen.queryByTestId('editor-thread-system-prompt')).toBeNull();
    expect(
      screen.getAllByRole('alert').some((alert) => alert.textContent === 'thread unavailable')
    ).toBe(true);
  });
});

describe('ContextSection thread system prompt', () => {
  it('is a leaf disclosure, closed by default, that reveals the editor on open', async () => {
    render(<ContextSection threadId={THREAD_ID} />);
    const toggle = await promptToggle('None');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('editor-thread-system-prompt')).toBeNull();

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByTestId('editor-thread-system-prompt')).toBeInTheDocument();
  });

  it('summarizes a saved prompt as custom instructions', async () => {
    api.threads.get.mockImplementation(async (id: string) => ({
      id,
      threadSystemPrompt: 'Be brief.',
      projectId: null,
    }));
    render(<ContextSection threadId={THREAD_ID} />);
    expect(await promptToggle('Custom instructions')).toBeInTheDocument();
  });

  it('keeps the drag-to-link hint reachable while closed', async () => {
    render(<ContextSection threadId={THREAD_ID} />);
    await promptToggle();
    expect(
      screen.getByRole('button', { name: 'About the thread system prompt' })
    ).toBeInTheDocument();
  });

  it('uses explicit Save (no autosave) with a per-thread unsaved draft', async () => {
    render(<ContextSection threadId={THREAD_ID} />);
    await openPrompt();
    const editor = await screen.findByTestId('editor-thread-system-prompt');
    expect(editor).toHaveAttribute('data-save-mode', 'manual');
    expect(editor).toHaveAttribute(
      'data-draft-key',
      `snaglet:draft:thread-system-prompt:${THREAD_ID}`
    );
  });
});

describe('ContextSection notifications', () => {
  it('renders the Notifications row for this thread', async () => {
    render(<ContextSection threadId={THREAD_ID} />);
    expect(await screen.findByTestId('notifications-row')).toHaveAttribute(
      'data-thread',
      THREAD_ID
    );
  });
});

describe('ContextSection text size', () => {
  it('offers the thread’s text size, Small by default', async () => {
    render(<ContextSection threadId={THREAD_ID} />);
    const group = await screen.findByRole('radiogroup', { name: 'Text size' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Small' })).toHaveAttribute('aria-checked', 'true');
  });
});
