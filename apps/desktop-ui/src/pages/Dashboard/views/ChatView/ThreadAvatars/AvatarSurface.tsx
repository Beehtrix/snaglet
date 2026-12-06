import type { ReactNode } from 'react';
import { AnchoredDialog } from '../AnchoredDialog';
import styles from './ThreadAvatars.module.scss';

interface AvatarSurfaceProps {
  anchor: HTMLElement;
  label: string;
  width: number;
  onDismiss: () => void;
  children: ReactNode;
}

/** A dialog opening above a control in the avatar row. */
export function AvatarSurface({ anchor, label, width, onDismiss, children }: AvatarSurfaceProps) {
  return (
    <AnchoredDialog
      anchor={anchor}
      label={label}
      width={width}
      side="above"
      gap={8}
      maxHeight={620}
      className={styles.surface}
      onDismiss={onDismiss}
    >
      {children}
    </AnchoredDialog>
  );
}
