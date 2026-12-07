/**
 * ThreadProjectSelect: the thread's project picker in the thread top bar.
 * Options come from the shared project list; the thread's own project is read
 * from its record and re-read on tree-shape events so the picker follows the
 * thread. A change applies optimistically through `threadsApi.setProject` and
 * rolls back when the server refuses.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContainerTreeNode } from '@desktop/utils/api';
import {
  emitLibraryEvent,
  onLibraryEvent,
  type LibraryEvent,
} from '@desktop/utils/workspaceEvents';
import { __resetProjectListForTests } from '@desktop/features/database/projectList';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '/api');
  vi.stubEnv('VITE_APP_NAME', 'Snaglet');
});

const api = vi.hoisted(() => ({
  threads: {
    get: vi.fn(),
    setProject: vi.fn(),
  },
  containers: { listTree: vi.fn() },
}));

vi.mock('@desktop/utils/api', async () => {
  const actual = await vi.importActual<typeof import('@desktop/utils/api')>('@desktop/utils/api');
  return {
    ...actual,
    threadsApi: api.threads,
    containersApi: { ...actual.containersApi, listTree: api.containers.listTree },
  };
});

import { ThreadProjectSelect } from './ThreadProjectSelect';

const THREAD_ID = 'thread-1111111111111-aaaaaaaaa';
const OTHER_THREAD_ID = 'thread-2222222222222-bbbbbbbbb';
const PROJECT_A = 'container-1111111111111-aaaaaaaaa';
const PROJECT_B = 'container-2222222222222-bbbbbbbbb';
const PROJECT_NESTED = 'container-3333333333333-ccccccccc';
const FOLDER = 'container-4444444444444-ddddddddd';
const timestamp = '2026-01-01T00:00:00.000Z';

function container(
  id: string,
  name: string,
  category: ContainerTreeNode['category'],
  children: ContainerTreeNode['children'] = []
): ContainerTreeNode {
  return {
    kind: 'container',
    id,
    parentId: null,
    name,
    sortOrder: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
    children,
    category,
    folderPath: null,
    githubUrl: null,
  };
}

/** The server's view of each thread's project; `setProject` writes here. */
let threadProjects: Record<string, string | null> = {};
let events: LibraryEvent[] = [];
let stop: () => void = () => undefined;

beforeEach(() => {
  __resetProjectListForTests();
  threadProjects = { [THREAD_ID]: PROJECT_A, [OTHER_THREAD_ID]: PROJECT_B };
  api.threads.get.mockReset().mockImplementation(async (id: string) => ({
    id,
    projectId: threadProjects[id] ?? null,
  }));
  api.threads.setProject.mockReset().mockImplementation(async (id: string, next: string | null) => {
    threadProjects[id] = next;
    return { id, projectId: next };
  });
  api.containers.listTree
    .mockReset()
    .mockResolvedValue([
      container(PROJECT_A, 'Project A', 'project'),
      container(PROJECT_B, 'Project B', 'project'),
      container(FOLDER, 'Archive', null, [container(PROJECT_NESTED, 'Nested', 'project')]),
    ]);
  events = [];
  stop = onLibraryEvent((event) => events.push(event));
});

afterEach(() => stop());

const select = async () => {
  const el = (await screen.findByLabelText('Thread project')) as HTMLSelectElement;
  await waitFor(() => expect(el).not.toBeDisabled());
  return el;
};

describe('ThreadProjectSelect', () => {
  it('shows the thread’s current project and every project (with lineage) plus "No project"', async () => {
    render(<ThreadProjectSelect threadId={THREAD_ID} />);
    const el = await select();
    expect(el.value).toBe(PROJECT_A);
    expect(Array.from(el.options).map((o) => o.textContent)).toEqual([
      'No project',
      'Archive / Nested',
      'Project A',
      'Project B',
    ]);
    // The thread's project comes from its record, not from a tree scan.
    expect(api.threads.get).toHaveBeenCalledWith(THREAD_ID);
  });

  it('selects "No project" for a flat thread', async () => {
    threadProjects[THREAD_ID] = null;
    render(<ThreadProjectSelect threadId={THREAD_ID} />);
    expect((await select()).value).toBe('');
  });

  it('moves the thread to the chosen project and notifies tree consumers', async () => {
    const user = userEvent.setup();
    render(<ThreadProjectSelect threadId={THREAD_ID} />);
    const el = await select();

    await user.selectOptions(el, PROJECT_B);

    expect(api.threads.setProject).toHaveBeenCalledWith(THREAD_ID, PROJECT_B);
    await waitFor(() => expect(el.value).toBe(PROJECT_B));
    expect(events).toContainEqual({
      type: 'tree-invalidated',
      ids: [THREAD_ID, PROJECT_A, PROJECT_B],
    });
  });

  it('makes the thread flat when "No project" is chosen', async () => {
    const user = userEvent.setup();
    render(<ThreadProjectSelect threadId={THREAD_ID} />);
    const el = await select();

    await user.selectOptions(el, '');

    expect(api.threads.setProject).toHaveBeenCalledWith(THREAD_ID, null);
    await waitFor(() => expect(el.value).toBe(''));
  });

  it('rolls back and shows the error when the move is refused', async () => {
    const user = userEvent.setup();
    api.threads.setProject.mockRejectedValue(new Error('project_id must be a project container'));
    render(<ThreadProjectSelect threadId={THREAD_ID} />);
    const el = await select();

    await user.selectOptions(el, PROJECT_B);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'project_id must be a project container'
    );
    expect(el.value).toBe(PROJECT_A);
    expect(events).toEqual([]);
  });

  it('relabels when the thread is moved to another project elsewhere', async () => {
    render(<ThreadProjectSelect threadId={THREAD_ID} />);
    const el = await select();
    expect(el.value).toBe(PROJECT_A);

    // A sidebar drag moved the thread: the server now reports Project B.
    threadProjects[THREAD_ID] = PROJECT_B;
    await act(async () =>
      emitLibraryEvent({ type: 'node-moved', kind: 'thread', id: THREAD_ID, parentId: PROJECT_B })
    );
    await waitFor(() => expect(el.value).toBe(PROJECT_B));
    expect(api.threads.setProject).not.toHaveBeenCalled();

    // Unrelated events do not re-read the thread.
    const reads = api.threads.get.mock.calls.length;
    await act(async () =>
      emitLibraryEvent({ type: 'doc-saved', id: 'doc-1111111111111-aaaaaaaaa', content: '' })
    );
    expect(api.threads.get).toHaveBeenCalledTimes(reads);
  });

  it('does not write a stale rollback into the next thread when the thread switches mid-save', async () => {
    const user = userEvent.setup();
    let reject: (err: Error) => void = () => undefined;
    api.threads.setProject.mockImplementation(
      () =>
        new Promise((_resolve, rej) => {
          reject = rej;
        })
    );
    const view = render(<ThreadProjectSelect threadId={THREAD_ID} />);
    const el = await select();

    await user.selectOptions(el, PROJECT_NESTED);
    expect(api.threads.setProject).toHaveBeenCalledWith(THREAD_ID, PROJECT_NESTED);

    // The pane moves on to another thread while the save is still pending.
    view.rerender(<ThreadProjectSelect threadId={OTHER_THREAD_ID} />);
    const next = await select();
    expect(next.value).toBe(PROJECT_B);

    await act(async () => reject(new Error('Project not found')));

    // The first thread's rollback (to Project A) and its error stay out of
    // the picker now showing the second thread.
    expect(next.value).toBe(PROJECT_B);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(next).not.toBeDisabled();
  });

  it('labels the picker "Project" in the bar', async () => {
    render(<ThreadProjectSelect threadId={THREAD_ID} />);
    await select();
    expect(screen.getByText('Project')).toBeVisible();
  });

  it('surfaces a project list load failure', async () => {
    api.containers.listTree.mockRejectedValue(new Error('HTTP 502'));
    render(<ThreadProjectSelect threadId={THREAD_ID} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 502');
    expect(screen.getByLabelText('Thread project')).toBeDisabled();
  });
});
