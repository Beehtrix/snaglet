import type { FC } from 'react';
import { Section, Segmented } from '@desktop/components';
import {
  THREAD_TEXT_PX,
  THREAD_TEXT_SIZES,
  THREAD_TEXT_SIZE_LABELS,
  isThreadTextSize,
  setThreadTextSize,
  useThreadTextSize,
} from '../threadTextSize';
import { InfoHint } from './InfoHint';
import styles from './ChatSettings.module.scss';

interface TextSizeSectionProps {
  threadId: string;
}

/**
 * How large this thread's messages read: one "A" per size, drawn at that
 * size, and a sample line at the chosen one. Applies live to the open chat.
 * A per-device view preference (see threadTextSize.ts).
 */
export const TextSizeSection: FC<TextSizeSectionProps> = ({ threadId }) => {
  const size = useThreadTextSize(threadId);
  return (
    <Section
      label={
        <span className={styles.labelWithHint}>
          Text size
          <InfoHint
            topic="the thread's text size"
            text="How large this thread's messages and composer read on this device. Other threads keep their own size."
          />
        </span>
      }
    >
      <Segmented
        fullWidth
        className={styles.textSizeGroup}
        aria-label="Text size"
        value={size}
        onChange={(next) => {
          if (isThreadTextSize(next)) setThreadTextSize(threadId, next);
        }}
      >
        {THREAD_TEXT_SIZES.map((option) => (
          <Segmented.Option
            key={option}
            value={option}
            aria-label={THREAD_TEXT_SIZE_LABELS[option]}
            title={THREAD_TEXT_SIZE_LABELS[option]}
          >
            <span style={{ fontSize: THREAD_TEXT_PX[option] }}>A</span>
          </Segmented.Option>
        ))}
      </Segmented>
      <div className={styles.textSizePreview}>
        <span className={styles.textSizeName}>{THREAD_TEXT_SIZE_LABELS[size]}</span>
        <span data-testid="text-size-sample" style={{ fontSize: THREAD_TEXT_PX[size] }}>
          Aa Bb Cc 123
        </span>
      </div>
    </Section>
  );
};
