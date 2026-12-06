import { useEffect, useState } from 'react';
import { projectsApi, type ProjectRecord } from '@desktop/utils/api';
import { getErrorMessage } from '@snaglet/shared/utils';

interface ProjectState {
  project: ProjectRecord | null;
  error: string | null;
}

const EMPTY_PROJECT: ProjectState = { project: null, error: null };

/** A null id skips loading; a fresh request key reloads details for a new embedding job. */
export function useProject(projectId: string | null, requestKey?: string): ProjectState {
  const [state, setState] = useState<ProjectState>(EMPTY_PROJECT);
  useEffect(() => {
    let canceled = false;
    setState(EMPTY_PROJECT);
    if (!projectId) return;
    void projectsApi
      .get(projectId)
      .then((project) => {
        if (!canceled) setState({ project, error: null });
      })
      .catch((err: unknown) => {
        const error = getErrorMessage(err);
        console.error('useProject: failed to load project', error);
        if (!canceled) setState({ project: null, error });
      });
    return () => {
      canceled = true;
    };
  }, [projectId, requestKey]);
  return state;
}
