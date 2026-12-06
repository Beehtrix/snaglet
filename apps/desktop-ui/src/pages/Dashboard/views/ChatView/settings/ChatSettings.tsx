import type { FC, ReactNode } from 'react';
import { Stack } from '@desktop/components';
import { OpenInSidebarButton } from '../../../chrome/PaneChrome/openInSidebar';
import { ConversationLimits } from './ConversationLimits';
import { HistorySection, type HistorySectionProps } from './HistorySection';
import { RoutingSection } from './RoutingSection';
import { TextSizeSection } from './TextSizeSection';
import { ThreadInstructionsSection } from './ThreadInstructionsSection';
import styles from './ChatSettings.module.scss';

interface ChatSettingsProps extends HistorySectionProps {
  /** Agents in the thread: "Who replies" only matters with more than one. */
  agentCount: number;
  /**
   * The Trim view while it is open, else null. ChatView owns trim state (the
   * message list dims against the same plan); this surface only hosts it.
   */
  trimPanel?: ReactNode;
}

/** Thread settings: one scrolling page, replaced by the Trim view while it is open. */
export const ChatSettings: FC<ChatSettingsProps> = ({
  agentCount,
  trimPanel = null,
  ...history
}) => {
  if (trimPanel) {
    return (
      <div className={styles.root}>
        <div className={`${styles.body} ${styles.bodyFlush}`}>{trimPanel}</div>
      </div>
    );
  }

  const { threadId, helperThread } = history;
  return (
    <div className={styles.root}>
      <div className={styles.openInSidebarRow}>
        <OpenInSidebarButton />
      </div>
      <div className={styles.body}>
        <Stack gap={4} className={styles.page}>
          {/* A helper's thread is hidden and Snaglet sets its limits itself
              (see resolveThreadRuntimeConfig), so it keeps only History. */}
          {!helperThread && (
            <>
              <TextSizeSection threadId={threadId} />
              {agentCount > 1 && <RoutingSection threadId={threadId} />}
              <ThreadInstructionsSection threadId={threadId} />
              <ConversationLimits threadId={threadId} />
            </>
          )}
          <HistorySection {...history} />
        </Stack>
      </div>
    </div>
  );
};
