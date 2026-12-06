import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

const api = vi.hoisted(() => ({ threads: { get: vi.fn() } }));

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

import { ThreadInstructionsSection } from './ThreadInstructionsSection';

const THREAD_ID = 'thread-1111111111111-aaaaaaaaa';

beforeEach(() => {
  api.threads.get.mockReset().mockImplementation(async (id: string) => ({
    id,
    threadSystemPrompt: '',
  }));
});

const toggle = (summary?: string) =>
  screen.findByRole('button', {
    name: summary ? `Thread instructions, ${summary}` : /^Thread instructions/,
  });

const open = async () => userEvent.click(await toggle());

describe('ThreadInstructionsSection', () => {
  it('replaces the loading hint with the error when the thread cannot load', async () => {
    api.threads.get.mockRejectedValue(new Error('thread unavailable'));
    render(<ThreadInstructionsSection threadId={THREAD_ID} />);
    await open();

    await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
    expect(screen.queryByTestId('editor-thread-system-prompt')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('thread unavailable');
  });

  it('is a leaf disclosure, closed by default, that reveals the editor on open', async () => {
    render(<ThreadInstructionsSection threadId={THREAD_ID} />);
    const button = await toggle('None');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('editor-thread-system-prompt')).toBeNull();

    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByTestId('editor-thread-system-prompt')).toBeInTheDocument();
  });

  it('summarizes saved instructions as custom', async () => {
    api.threads.get.mockImplementation(async (id: string) => ({
      id,
      threadSystemPrompt: 'Be brief.',
    }));
    render(<ThreadInstructionsSection threadId={THREAD_ID} />);
    expect(await toggle('Custom')).toBeInTheDocument();
  });

  it('keeps the drag-to-link hint reachable while closed', async () => {
    render(<ThreadInstructionsSection threadId={THREAD_ID} />);
    await toggle();
    expect(
      screen.getByRole('button', { name: 'About the thread instructions' })
    ).toBeInTheDocument();
  });

  it('uses explicit Save (no autosave) with a per-thread unsaved draft', async () => {
    render(<ThreadInstructionsSection threadId={THREAD_ID} />);
    await open();
    const editor = await screen.findByTestId('editor-thread-system-prompt');
    expect(editor).toHaveAttribute('data-save-mode', 'manual');
    expect(editor).toHaveAttribute(
      'data-draft-key',
      `snaglet:draft:thread-system-prompt:${THREAD_ID}`
    );
  });
});
