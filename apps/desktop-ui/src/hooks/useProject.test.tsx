import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectRecord } from '@desktop/utils/api';

interface ProjectSelection {
  selected: string | null;
}

const getProject = vi.hoisted(() => vi.fn<(id: string) => Promise<ProjectRecord>>());
vi.mock('@desktop/utils/api', () => ({ projectsApi: { get: getProject } }));

import { useProject } from './useProject';

function project(id: string): ProjectRecord {
  return {
    id,
    name: 'Test project',
    folderPath: '/workspace/project',
    containerId: id,
    githubUrl: null,
    description: null,
    fileIndexingEnabled: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function deferredProject() {
  let resolve: (record: ProjectRecord) => void = () => undefined;
  const promise = new Promise<ProjectRecord>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

beforeEach(() => getProject.mockReset());

describe('useProject', () => {
  it('ignores a late response from the previously selected project', async () => {
    const first = deferredProject();
    const second = deferredProject();
    getProject.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const firstId = 'container-1111111111111-aaaaaaaaa';
    const secondId = 'container-2222222222222-bbbbbbbbb';
    const { result, rerender } = renderHook(({ id }) => useProject(id), {
      initialProps: { id: firstId },
    });
    rerender({ id: secondId });
    await act(async () => second.resolve(project(secondId)));
    expect(result.current.project?.id).toBe(secondId);
    await act(async () => first.resolve(project(firstId)));
    expect(result.current.project?.id).toBe(secondId);
    expect(result.current.error).toBeNull();
  });

  it('clears loaded details and skips requests when no project is selected', async () => {
    const id = 'container-1111111111111-aaaaaaaaa';
    getProject.mockResolvedValueOnce(project(id));
    const initialProps: ProjectSelection = { selected: id };
    const { result, rerender } = renderHook(
      ({ selected }: ProjectSelection) => useProject(selected),
      {
        initialProps,
      }
    );
    await act(async () => {});
    expect(result.current.project?.id).toBe(id);
    rerender({ selected: null });
    expect(result.current.project).toBeNull();
    expect(result.current.error).toBeNull();
    expect(getProject).toHaveBeenCalledExactlyOnceWith(id);
  });
});
