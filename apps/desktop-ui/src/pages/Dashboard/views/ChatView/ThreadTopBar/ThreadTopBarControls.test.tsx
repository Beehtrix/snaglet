import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./ThreadProjectSelect', () => ({
  ThreadProjectSelect: ({ threadId }: { threadId: string }) => (
    <select aria-label="Thread project" data-thread={threadId} />
  ),
}));
vi.mock('./ThreadFolderPicker', () => ({
  ThreadFolderPicker: ({ threadId }: { threadId: string }) => (
    <button type="button" data-thread={threadId}>
      Thread folder
    </button>
  ),
}));

import { ThreadTopBarControls } from './ThreadTopBarControls';

const group = () => screen.getByRole('group', { name: 'Thread project, folder and clear' });

describe('ThreadTopBarControls', () => {
  it('offers the project, the folder, then Clear, for this thread', () => {
    render(<ThreadTopBarControls threadId="thread-1" onClear={vi.fn()} />);
    const project = within(group()).getByRole('combobox', { name: 'Thread project' });
    const folder = within(group()).getByRole('button', { name: 'Thread folder' });
    const clear = within(group()).getByRole('button', { name: 'Clear' });
    expect(project).toHaveAttribute('data-thread', 'thread-1');
    expect(folder).toHaveAttribute('data-thread', 'thread-1');
    expect(project.compareDocumentPosition(folder) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(folder.compareDocumentPosition(clear) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Clear asks for the confirmation, by mouse and by keyboard', async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    render(<ThreadTopBarControls threadId="thread-1" onClear={onClear} />);
    const clear = screen.getByRole('button', { name: 'Clear' });

    await user.click(clear);
    expect(onClear).toHaveBeenCalledTimes(1);

    clear.focus();
    await user.keyboard('{Enter}');
    expect(onClear).toHaveBeenCalledTimes(2);
  });

  it('a subagent’s thread gets Clear only', () => {
    render(<ThreadTopBarControls threadId="thread-1" showLocation={false} onClear={vi.fn()} />);
    expect(screen.queryByRole('combobox', { name: 'Thread project' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thread folder' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeInTheDocument();
  });
});
