import type { FC } from 'react';
import { Button } from '@desktop/components';
import styles from './ThreadTopBar.module.scss';

interface ClearThreadButtonProps {
  /** Opens the confirmation (ClearThreadModal); nothing is deleted before it. */
  onClear: () => void;
}

export const ClearThreadButton: FC<ClearThreadButtonProps> = ({ onClear }) => (
  <Button
    variant="danger"
    size="sm"
    className={styles.clear}
    title="Permanently delete this thread’s messages. Asks before anything is removed."
    onClick={onClear}
  >
    Clear
  </Button>
);
