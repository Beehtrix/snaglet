import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { Button, TextInput } from '@desktop/components';
import { FolderIcon } from '@desktop/components/Icons';
import { useAnchoredPosition, usePopover } from '@desktop/components/Popover';
import { socketClient } from '@desktop/socket';
import { threadsApi, type ThreadWorkingDirectory } from '@desktop/utils/api';
import { onLibraryEvent } from '@desktop/utils/workspaceEvents';
import { getErrorMessage } from '@snaglet/shared/utils';
import styles from './ThreadTopBar.module.scss';

const SOURCE_LABEL: Record<ThreadWorkingDirectory['source'], string> = {
  thread: 'Set on this thread',
  project: 'The project folder (default)',
  home: 'Snaglet home (default)',
};

const SURFACE_WIDTH = 340;

function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

interface ThreadFolderPickerProps {
  threadId: string;
}

/**
 * The folder this thread's agents start in when they wake (the working
 * directory of their shell and file tools), in the thread top bar. The default
 * is the project's linked folder, or Snaglet home when the thread isn't in a
 * project with a folder; a person can instead point the thread at one folder
 * inside the project, such as a worktree. The server decides what is allowed
 * and what is actually used, so this shows its answer rather than guessing.
 */
export const ThreadFolderPicker: FC<ThreadFolderPickerProps> = ({ threadId }) => {
  const [info, setInfo] = useState<ThreadWorkingDirectory | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const popover = usePopover();
  const { close } = popover;

  useEffect(() => {
    setInfo(null);
    close();
  }, [threadId, close]);

  useEffect(() => {
    let canceled = false;
    setLoadError(null);
    threadsApi
      .getWorkingDirectory(threadId)
      .then((next) => {
        if (!canceled) setInfo(next);
      })
      .catch((err: unknown) => {
        if (!canceled) setLoadError(getErrorMessage(err, 'Failed to load the folder'));
      });
    return () => {
      canceled = true;
    };
  }, [threadId, reloads]);

  // The default folder follows the thread's project, so a move re-reads it.
  useEffect(
    () =>
      onLibraryEvent((event) => {
        if (event.type === 'node-moved' || event.type === 'tree-invalidated') {
          setReloads((n) => n + 1);
        }
      }),
    []
  );

  const handleSaved = useCallback(() => {
    setReloads((n) => n + 1);
    close();
  }, [close]);

  const name = info ? folderName(info.effective) : loadError ? 'Unavailable' : 'Loading…';
  const problem = info?.overrideProblem ?? null;
  const label = info
    ? `Thread folder: ${info.effective}${problem ? ' (the saved folder can’t be used)' : ''}`
    : loadError
      ? `Thread folder unavailable: ${loadError}`
      : 'Thread folder: loading';
  const trigger = popover.triggerRef.current;

  return (
    <>
      <button
        {...popover.triggerProps}
        className={styles.folder}
        aria-label={label}
        aria-haspopup="dialog"
        title={info?.effective ?? loadError ?? undefined}
        disabled={info === null}
        data-problem={problem ? '' : undefined}
      >
        <FolderIcon />
        <span className={styles.folderName}>{name}</span>
      </button>
      {popover.open && info && trigger && (
        <FolderSurface
          threadId={threadId}
          info={info}
          anchor={trigger}
          surfaceProps={popover.surfaceProps}
          onSaved={handleSaved}
        />
      )}
    </>
  );
};

interface FolderSurfaceProps {
  threadId: string;
  info: ThreadWorkingDirectory;
  anchor: HTMLElement;
  surfaceProps: ReturnType<typeof usePopover>['surfaceProps'];
  onSaved: () => void;
}

const FolderSurface: FC<FolderSurfaceProps> = ({
  threadId,
  info,
  anchor,
  surfaceProps,
  onSaved,
}) => {
  const [draft, setDraft] = useState(info.workingDirectory ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { position } = useAnchoredPosition({
    anchor,
    surfaceRef: surfaceProps.ref,
    width: SURFACE_WIDTH,
    align: 'end',
  });

  // A hidden surface can't take focus, so focus moves in once it is placed.
  const placed = position !== null;
  const fieldRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!placed) return;
    const field = fieldRef.current;
    if (field && !field.disabled) field.focus({ preventScroll: true });
    else surfaceProps.ref.current?.focus({ preventScroll: true });
  }, [placed, surfaceProps.ref]);

  const save = async (value: string | null) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await threadsApi.setWorkingDirectory(threadId, value);
      onSaved();
    } catch (err: unknown) {
      // The server's reason ("must be inside the project folder", "does not exist").
      setError(getErrorMessage(err, 'Save failed'));
      setSaving(false);
    }
  };

  const choose = async () => {
    setError(null);
    try {
      const picked = await socketClient.pickFolder('Choose the thread folder');
      if (picked) setDraft(picked);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to open the folder picker'));
    }
  };

  const saved = info.workingDirectory ?? '';
  const trimmed = draft.trim();
  const dirty = trimmed !== saved;
  const canSet = info.projectFolder != null;

  return createPortal(
    <div
      {...surfaceProps}
      role="dialog"
      aria-modal={false}
      aria-label="Thread folder"
      tabIndex={-1}
      className={styles.folderSurface}
      style={position ?? { position: 'fixed', visibility: 'hidden', width: SURFACE_WIDTH }}
      data-floating-layer=""
    >
      <p className={styles.folderHeading}>Folder this thread works in</p>
      <code className={styles.folderPath} data-testid="effective-folder">
        {info.effective}
      </code>
      <span className={styles.folderSource}>
        {SOURCE_LABEL[info.source]}
        {info.source === 'thread' && info.workingDirectory == null
          ? ', inherited from the parent thread'
          : ''}
      </span>
      {info.overrideProblem && (
        <p className={styles.folderWarning} role="status">
          The saved folder can&rsquo;t be used: {info.overrideProblem} Agents start in the default
          above until it&rsquo;s fixed or cleared.
        </p>
      )}
      <TextInput
        ref={fieldRef}
        size="sm"
        aria-label="Thread working folder"
        placeholder={
          canSet ? `${info.projectFolder}/.snaglet/worktrees/…` : 'Needs a project with a folder'
        }
        value={draft}
        disabled={!canSet || saving}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && dirty && trimmed) {
            event.preventDefault();
            void save(trimmed);
          }
        }}
      />
      <p className={styles.folderHint}>
        {canSet
          ? 'An existing folder inside the project’s folder, such as a worktree under .snaglet/worktrees. Leave it empty to use the default.'
          : 'This thread isn’t in a project with a linked folder, so agents start in Snaglet home. Choose a project with a folder to pick one.'}
      </p>
      <div className={styles.folderActions}>
        <Button
          size="sm"
          variant="primary"
          disabled={!canSet || saving || !dirty || !trimmed}
          onClick={() => void save(trimmed)}
        >
          Save folder
        </Button>
        <Button
          size="sm"
          variant="neutral"
          disabled={!canSet || saving}
          onClick={() => void choose()}
        >
          Choose a folder…
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={saving || (!info.workingDirectory && !draft)}
          onClick={() => {
            if (info.workingDirectory) void save(null);
            else setDraft('');
          }}
        >
          Use the default
        </Button>
      </div>
      {error && (
        <div className={styles.folderError} role="alert">
          {error}
        </div>
      )}
    </div>,
    document.body
  );
};
