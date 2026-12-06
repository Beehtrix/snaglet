import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FC } from 'react';
import { Select } from '@desktop/components';
import { projectOptionLabel, useProjectList } from '@desktop/features/database';
import { threadsApi } from '@desktop/utils/api';
import { emitLibraryEvent, onLibraryEvent } from '@desktop/utils/workspaceEvents';
import { getErrorMessage } from '@snaglet/shared/utils';
import styles from './ThreadTopBar.module.scss';

interface ThreadProjectSelectProps {
  threadId: string;
}

/**
 * The thread's project, in the thread top bar. Choosing one is the same as
 * dragging the thread onto a project in the sidebar. The project is re-read
 * whenever the tree is reshaped, so the picker follows the thread; a change
 * applies optimistically and rolls back on failure.
 */
export const ThreadProjectSelect: FC<ThreadProjectSelectProps> = ({ threadId }) => {
  const { projects, error: projectsError } = useProjectList();
  // `undefined` until the thread has loaded.
  const [projectId, setProjectId] = useState<string | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A save that outlives a thread switch must not write its outcome into the
  // next thread's picker.
  const threadIdRef = useRef(threadId);
  threadIdRef.current = threadId;

  useEffect(() => {
    let canceled = false;
    let sequence = 0;
    setProjectId(undefined);
    setSaving(false);
    setError(null);

    const load = () => {
      const request = ++sequence;
      threadsApi
        .get(threadId)
        .then((thread) => {
          if (canceled || request !== sequence) return;
          setProjectId(thread.projectId);
        })
        .catch((err: unknown) => {
          if (canceled || request !== sequence) return;
          setError(getErrorMessage(err, 'Failed to load thread'));
        });
    };

    const unsubscribe = onLibraryEvent((event) => {
      if (
        event.type === 'node-moved' ||
        event.type === 'tree-invalidated' ||
        event.type === 'renamed' ||
        event.type === 'archive-changed'
      ) {
        load();
      }
    });
    load();
    return () => {
      canceled = true;
      unsubscribe();
    };
  }, [threadId]);

  const handleChange = useCallback(
    async (e: ChangeEvent<HTMLSelectElement>) => {
      if (projectId === undefined) return;
      const target = threadId;
      const next = e.target.value || null;
      const previous = projectId;
      if (next === previous) return;
      setProjectId(next);
      setSaving(true);
      setError(null);
      try {
        await threadsApi.setProject(target, next);
        emitLibraryEvent({
          type: 'tree-invalidated',
          ids: [target, previous, next].filter((id): id is string => id !== null),
        });
      } catch (err: unknown) {
        if (threadIdRef.current !== target) return;
        setProjectId(previous);
        setError(getErrorMessage(err, 'Failed to move thread'));
      } finally {
        if (threadIdRef.current === target) setSaving(false);
      }
    },
    [projectId, threadId]
  );

  const shownError = error ?? projectsError;

  return (
    <>
      {shownError && (
        <span className={styles.error} role="alert" title={shownError}>
          {shownError}
        </span>
      )}
      <label className={styles.project}>
        <span className={styles.projectLabel}>Project</span>
        <span className={styles.projectSelect}>
          <Select
            size="sm"
            aria-label="Thread project"
            title="The project this thread belongs to"
            value={projectId ?? ''}
            disabled={projects === null || projectId === undefined || saving}
            onChange={(e) => void handleChange(e)}
          >
            <option value="">No project</option>
            {projects?.map((project) => (
              <option key={project.id} value={project.id}>
                {projectOptionLabel(project)}
              </option>
            ))}
          </Select>
        </span>
      </label>
    </>
  );
};
