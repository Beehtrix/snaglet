import type { FC } from 'react';
import { ClearThreadButton } from './ClearThreadButton';
import { ThreadFolderPicker } from './ThreadFolderPicker';
import { ThreadProjectSelect } from './ThreadProjectSelect';
import styles from './ThreadTopBar.module.scss';

interface ThreadTopBarControlsProps {
  threadId: string;
  /**
   * Offer the project and the folder. Off for a subagent helper's hidden
   * thread, which takes both from the thread that started it.
   */
  showLocation?: boolean;
  onClear: () => void;
}

export const ThreadTopBarControls: FC<ThreadTopBarControlsProps> = ({
  threadId,
  showLocation = true,
  onClear,
}) => (
  <div className={styles.controls} role="group" aria-label="Thread project, folder and clear">
    {showLocation && (
      <>
        <ThreadProjectSelect threadId={threadId} />
        <ThreadFolderPicker threadId={threadId} />
      </>
    )}
    <ClearThreadButton onClear={onClear} />
  </div>
);
