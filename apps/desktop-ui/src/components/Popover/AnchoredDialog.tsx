import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPosition } from './useAnchoredPosition';
import { useDismissable } from './useDismissable';
import { useReturnFocus } from './useReturnFocus';
import { cn } from '@desktop/utils/classNames';
import styles from './Popover.module.scss';

interface AnchoredDialogProps {
  /** The control it opens from; a press there is left to the control's own toggle. */
  anchor: HTMLElement;
  label: string;
  width: number;
  side?: 'below' | 'above';
  align?: 'start' | 'end';
  gap?: number;
  maxHeight?: number;
  id?: string;
  className?: string;
  /** A press on a match outside the dialog leaves it open. */
  keepOpenSelector?: string;
  onDismiss: () => void;
  children: ReactNode;
}

/**
 * A non-modal dialog portaled out of the pane and pinned to the control that
 * opened it. Escape or a press outside closes it, and focus returns to the
 * control.
 */
export function AnchoredDialog({
  anchor,
  label,
  width,
  side,
  align,
  gap,
  maxHeight,
  id,
  className,
  keepOpenSelector,
  onDismiss,
  children,
}: AnchoredDialogProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(anchor);
  anchorRef.current = anchor;
  const { position } = useAnchoredPosition({
    anchor,
    surfaceRef,
    width,
    side,
    align,
    gap,
    maxHeight,
  });
  const dismissProps = useDismissable({
    open: true,
    onDismiss,
    surfaceRef,
    triggerRef: anchorRef,
    keepOpenSelector,
  });
  useReturnFocus(true, surfaceRef, anchorRef);

  // A hidden surface can't take focus, so focus moves in once it is placed.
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
      id={id}
      role="dialog"
      aria-label={label}
      aria-modal={false}
      tabIndex={-1}
      className={cn(styles.anchored, className)}
      style={position ?? { visibility: 'hidden', width }}
      data-floating-layer=""
      {...dismissProps}
    >
      {children}
    </div>,
    document.body
  );
}
