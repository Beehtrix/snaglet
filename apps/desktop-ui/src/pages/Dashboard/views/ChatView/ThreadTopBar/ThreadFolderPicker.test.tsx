import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThreadWorkingDirectory } from '@desktop/utils/api';
import { emitLibraryEvent } from '@desktop/utils/workspaceEvents';
import { ThreadFolderPicker } from './ThreadFolderPicker';

const api = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), pick: vi.fn() }));
vi.mock('@desktop/socket', () => ({ socketClient: { pickFolder: api.pick } }));
vi.mock('@desktop/utils/api', () => ({
  threadsApi: { getWorkingDirectory: api.get, setWorkingDirectory: api.set },
}));

const THREAD = 'thread-test-a';
const PROJECT = '/projects/test';

function info(extra: Partial<ThreadWorkingDirectory> = {}): ThreadWorkingDirectory {
  return {
    id: THREAD,
    workingDirectory: null,
    effective: PROJECT,
    source: 'project',
    projectFolder: PROJECT,
    inheritedOverride: null,
    overrideProblem: null,
    ...extra,
  };
}

// Ends at the path, or at the note after it, so a folder inside `path` is no match.
const trigger = (path: string = PROJECT) =>
  screen.findByRole('button', { name: new RegExp(`^Thread folder: ${path}($| \\()`) });
const open = async (path?: string) => {
  fireEvent.click(await trigger(path));
  return screen.findByRole('dialog', { name: 'Thread folder' });
};
const field = () => screen.getByRole('textbox', { name: 'Thread working folder' });

beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue(info());
  api.set.mockResolvedValue({ id: THREAD, working_directory: null });
});
afterEach(cleanup);

describe('ThreadFolderPicker', () => {
  it('shows the current folder’s name on the button and its full path in the name', async () => {
    render(<ThreadFolderPicker threadId={THREAD} />);
    const button = await trigger();
    expect(button).toHaveTextContent('test');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens with the keyboard, focuses the field and closes on Escape back to the button', async () => {
    const user = userEvent.setup();
    render(<ThreadFolderPicker threadId={THREAD} />);
    const button = await trigger();
    button.focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('dialog', { name: 'Thread folder' })).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('effective-folder')).toHaveTextContent(PROJECT);
    expect(screen.getByText('The project folder (default)')).toBeInTheDocument();
    await waitFor(() => expect(field()).toHaveFocus());

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('with no project folder, agents start in Snaglet home and the field is closed', async () => {
    api.get.mockResolvedValue(
      info({ effective: '/home/test/.snaglet', source: 'home', projectFolder: null })
    );
    render(<ThreadFolderPicker threadId={THREAD} />);
    await open('/home/test/.snaglet');
    expect(screen.getByText('Snaglet home (default)')).toBeInTheDocument();
    expect(field()).toBeDisabled();
    expect(screen.getByText(/isn’t in a project with a linked folder/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save folder' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Choose a folder…' })).toBeDisabled();
  });

  it('saves the folder typed, closes, and shows the new folder on the button', async () => {
    const worktree = `${PROJECT}/.snaglet/worktrees/one`;
    api.get
      .mockResolvedValueOnce(info())
      .mockResolvedValueOnce(
        info({ workingDirectory: worktree, effective: worktree, source: 'thread' })
      );
    render(<ThreadFolderPicker threadId={THREAD} />);
    await open();
    expect(screen.getByRole('button', { name: 'Save folder' })).toBeDisabled();
    fireEvent.change(field(), { target: { value: `  ${worktree}  ` } });
    fireEvent.click(screen.getByRole('button', { name: 'Save folder' }));

    await waitFor(() => expect(api.set).toHaveBeenCalledWith(THREAD, worktree));
    expect(await trigger(worktree)).toHaveTextContent('one');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the server’s reason when it refuses a folder, and keeps what was typed', async () => {
    api.set.mockRejectedValue(
      new Error('Thread working directory must be inside the project folder')
    );
    render(<ThreadFolderPicker threadId={THREAD} />);
    await open();
    fireEvent.change(field(), { target: { value: '/elsewhere' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save folder' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('must be inside the project folder');
    expect(field()).toHaveValue('/elsewhere');
    expect(screen.getByTestId('effective-folder')).toHaveTextContent(PROJECT);
  });

  it('“Choose a folder…” puts the picked path in the field without saving it', async () => {
    const worktree = `${PROJECT}/.snaglet/worktrees/one`;
    api.pick.mockResolvedValue(worktree);
    render(<ThreadFolderPicker threadId={THREAD} />);
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a folder…' }));
    await waitFor(() => expect(field()).toHaveValue(worktree));
    expect(api.pick).toHaveBeenCalledWith('Choose the thread folder');
    expect(api.set).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save folder' })).toBeEnabled();
  });

  it('a canceled pick leaves the field alone', async () => {
    api.pick.mockResolvedValue(null);
    render(<ThreadFolderPicker threadId={THREAD} />);
    await open();
    fireEvent.change(field(), { target: { value: '/typed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Choose a folder…' }));
    await waitFor(() => expect(api.pick).toHaveBeenCalled());
    expect(field()).toHaveValue('/typed');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(api.set).not.toHaveBeenCalled();
  });

  it('says so when the folder picker cannot open', async () => {
    api.pick.mockRejectedValue(new Error('dialog unavailable'));
    render(<ThreadFolderPicker threadId={THREAD} />);
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a folder…' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('dialog unavailable');
    expect(field()).toHaveValue('');
  });

  it('“Use the default” clears a saved folder', async () => {
    const worktree = `${PROJECT}/.snaglet/worktrees/one`;
    api.get
      .mockResolvedValueOnce(
        info({ workingDirectory: worktree, effective: worktree, source: 'thread' })
      )
      .mockResolvedValueOnce(info());
    render(<ThreadFolderPicker threadId={THREAD} />);
    await open(worktree);
    expect(field()).toHaveValue(worktree);
    fireEvent.click(screen.getByRole('button', { name: 'Use the default' }));
    await waitFor(() => expect(api.set).toHaveBeenCalledWith(THREAD, null));
    expect(await trigger(PROJECT)).toHaveTextContent('test');
  });

  it('warns when a saved folder can’t be used and says what agents use instead', async () => {
    const gone = `${PROJECT}/.snaglet/worktrees/gone`;
    api.get.mockResolvedValue(
      info({
        workingDirectory: gone,
        overrideProblem: `Thread working directory does not exist: ${gone}.`,
      })
    );
    render(<ThreadFolderPicker threadId={THREAD} />);
    expect(await trigger()).toHaveAccessibleName(/the saved folder can’t be used/);
    await open();
    expect(screen.getByRole('status')).toHaveTextContent('The saved folder can’t be used');
    expect(screen.getByRole('status')).toHaveTextContent('does not exist');
  });

  it('says so when the folder comes from a parent thread', async () => {
    const parent = `${PROJECT}/.snaglet/worktrees/parent`;
    api.get.mockResolvedValue(
      info({ effective: parent, source: 'thread', inheritedOverride: parent })
    );
    render(<ThreadFolderPicker threadId={THREAD} />);
    await open(parent);
    expect(screen.getByText(/inherited from the parent thread/)).toBeInTheDocument();
  });

  it('re-reads the folder when the thread moves to another project', async () => {
    const other = '/projects/other';
    render(<ThreadFolderPicker threadId={THREAD} />);
    await trigger();
    api.get.mockResolvedValue(info({ effective: other, projectFolder: other }));
    await act(async () => emitLibraryEvent({ type: 'tree-invalidated', ids: [THREAD] }));
    expect(await trigger(other)).toHaveTextContent('other');
  });

  it('names a failed load on a disabled button', async () => {
    api.get.mockRejectedValue(new Error('Network down'));
    render(<ThreadFolderPicker threadId={THREAD} />);
    const button = await screen.findByRole('button', {
      name: 'Thread folder unavailable: Network down',
    });
    expect(button).toBeDisabled();
  });
});
