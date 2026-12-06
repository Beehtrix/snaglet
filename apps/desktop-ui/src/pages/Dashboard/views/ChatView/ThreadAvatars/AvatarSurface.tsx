import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPosition, useDismissable, useReturnFocus } from '@desktop/components/Popover';
import { cn } from '@desktop/utils/classNames';
import styles from './ThreadAvatars.module.scss';

interface AvatarSurfaceProps {
  /** The avatar or chip the surface opens above. */
  anchor: HTMLElement;
  label: string;
  width: number;
  onDismiss: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * A dialog floating above a control in the avatar row. Escape or a press
 * outside closes it, and focus returns to the control it opened from.
 */
export function AvatarSurface({
  anchor,
  label,
  width,
  onDismiss,
  className,
  children,
}: AvatarSurfaceProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(anchor);
  triggerRef.current = anchor;
  const { position } = useAnchoredPosition({
    anchor,
    surfaceRef,
    width,
    side: 'above',
    gap: 8,
    maxHeight: 620,
  });
  const dismissProps = useDismissable({ open: true, onDismiss, surfaceRef, triggerRef });
  useReturnFocus(true, surfaceRef, triggerRef);

  // A hidden surface cannot take focus, so focus moves in once it is placed.
  const placed = position !== null;
  useEffect(() => {
    if (!placed) return;
    const surface = surfaceRef.current;
    if (!surface || surface.contains(document.activeElement)) return;
    const target = surface.querySelector<HTMLElement>('[data-autofocus]') ?? surface;
    target.focus({ preventScroll: true });
  }, [placed]);

  return createPortal(
    <div
      ref={surfaceRef}
      role="dialog"
      aria-label={label}
      aria-modal={false}
      tabIndex={-1}
      className={cn(styles.surface, className)}
      style={position ?? { position: 'fixed', visibility: 'hidden', width }}
      data-floating-layer=""
      {...dismissProps}
    >
      {children}
    </div>,
    document.body
  );
}
