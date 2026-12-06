import { useEffect, useId, useRef, useState, type FC } from 'react';
import { Button, TextInput } from '@desktop/components';
import { FolderIcon } from '@desktop/components/Icons';
import { socketClient } from '@desktop/socket';
import { threadsApi, type ThreadWorkingDirectory } from '@desktop/utils/api';
import { onLibraryEvent } from '@desktop/utils/workspaceEvents';
import { getErrorMessage } from '@snaglet/shared/utils';
import { AnchoredDialog } from '@desktop/components/Popover';
import styles from './ThreadTopBar.module.scss';

const SOURCE_LABEL: Record<ThreadWorkingDirectory['source'], string> = {
  thread: 'Set on this thread',
  project: 'The project folder (default)',
  home: 'Snaglet home (default)',
};

function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

interface ThreadFolderPickerProps {
  threadId: string;
}

/**
 * The folder this thread's agents start in (the working directory of their
 * shell and file tools). The server decides what is allowed and used, so this
 * shows its answer rather than guessing.
 */
export const ThreadFolderPicker: FC<ThreadFolderPickerProps> = ({ threadId }) => {
  const [info, setInfo] = useState<ThreadWorkingDirectory | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const surfaceId = useId();

  useEffect(() => {
    setInfo(null);
    setOpen(false);
  }, [threadId]);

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

  const handleSaved = () => {
    setReloads((n) => n + 1);
    setOpen(false);
  };

  const problem = info?.overrideProblem ?? null;
  let name = 'Loading…';
  let label = 'Thread folder: loading';
  if (info) {
    name = folderName(info.effective);
    label = `Thread folder: ${info.effective}${problem ? ' (the saved folder can’t be used)' : ''}`;
  } else if (loadError) {
    name = 'Unavailable';
    label = `Thread folder unavailable: ${loadError}`;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.folder}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? surfaceId : undefined}
        title={info?.effective ?? loadError ?? undefined}
        disabled={info === null}
        data-problem={problem ? '' : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <FolderIcon />
        <span className={styles.folderName}>{name}</span>
      </button>
      {open && info && triggerRef.current && (
        <FolderSurface
          id={surfaceId}
          threadId={threadId}
          info={info}
          anchor={triggerRef.current}
          onClose={() => setOpen(false)}
          onSaved={handleSaved}
        />
      )}
    </>
  );
};

interface FolderSurfaceProps {
  id: string;
  threadId: string;
  info: ThreadWorkingDirectory;
  anchor: HTMLElement;
  onClose: () => void;
  onSaved: () => void;
}

const FolderSurface: FC<FolderSurfaceProps> = ({
  id,
  threadId,
  info,
  anchor,
  onClose,
  onSaved,
}) => {
  const [draft, setDraft] = useState(info.workingDirectory ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <AnchoredDialog
      id={id}
      anchor={anchor}
      label="Thread folder"
      width={340}
      align="end"
      className={styles.folderSurface}
      onDismiss={onClose}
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
        data-autofocus={canSet ? '' : undefined}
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
    </AnchoredDialog>
  );
};
