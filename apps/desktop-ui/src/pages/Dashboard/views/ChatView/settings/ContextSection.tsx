import { useCallback, useEffect, useState, type FC } from 'react';
import { threadsApi } from '@desktop/utils/api';
import { Button, Stack } from '@desktop/components';
import styles from './ChatSettings.module.scss';
import { getErrorMessage } from '@snaglet/shared/utils';
import { CompactAllAgentsPanel } from './CompactAllAgentsPanel';
import { ConversationLimits } from './ConversationLimits';
import { InfoHint } from './InfoHint';
import { NotificationsSection } from './NotificationsSection';
import { PromptEditorSection } from './PromptEditorSection';
import { TextSizeSection } from './TextSizeSection';

interface ContextSectionProps {
  threadId: string;
  onOpenTrim?: () => void;
}

/**
 * General section (section id `context`): the thread's text size on this
 * device, its system prompt, run-ended notifications, and the conversation
 * limits. The prompt editor saves explicitly (autosave would adopt
 * the trimmed server value mid-word); an unsaved draft is kept per thread in
 * localStorage.
 */
export const ContextSection: FC<ContextSectionProps> = ({ threadId, onOpenTrim }) => {
  const [savedValue, setSavedValue] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nearTrimThreshold, setNearTrimThreshold] = useState(false);
  // Until this settles the editor shows "Loading…"; a failed load shows its
  // error there instead of leaving "Loading…" up for good.
  useEffect(() => {
    let canceled = false;
    setLoadError(null);
    setSavedValue(null);
    threadsApi
      .get(threadId)
      .then((thread) => {
        if (canceled) return;
        setSavedValue(thread.threadSystemPrompt ?? '');
      })
      .catch((err) => {
        if (!canceled) setLoadError(getErrorMessage(err, 'Failed to load thread'));
      });
    return () => {
      canceled = true;
    };
  }, [threadId]);

  useEffect(() => {
    let canceled = false;
    setNearTrimThreshold(false);
    threadsApi
      .listParticipants(threadId)
      .then((participants) =>
        Promise.all(
          participants
            .filter((participant) => participant.kind === 'agent' && participant.agentId)
            .map((participant) =>
              threadsApi.getContextUsage(threadId, participant.agentId).catch(() => null)
            )
        )
      )
      .then((usages) => {
        if (canceled) return;
        setNearTrimThreshold(
          usages.some(
            (usage) =>
              usage != null &&
              usage.budget.tokenThreshold > 0 &&
              usage.tokens.messageTokens / usage.budget.tokenThreshold >= 0.75
          )
        );
      })
      .catch(() => {
        if (!canceled) setNearTrimThreshold(false);
      });
    return () => {
      canceled = true;
    };
  }, [threadId]);

  const handleSave = useCallback(
    async (next: string): Promise<string | void> => {
      // trimEnd preserves the prior behavior — system prompts shouldn't
      // accumulate trailing whitespace from the editor.
      const trimmed = next.trimEnd();
      await threadsApi.updateSystemPrompt(threadId, trimmed === '' ? null : trimmed);
      // The editor keeps the draft exactly as typed and takes `trimmed` as
      // its baseline; mirroring it here keeps the prop equal to it.
      setSavedValue(trimmed);
      return trimmed;
    },
    [threadId]
  );

  return (
    <Stack gap={4} className={styles.pane}>
      <TextSizeSection threadId={threadId} />

      <PromptEditorSection
        label="Thread system prompt"
        summary={
          savedValue === null
            ? undefined
            : savedValue.trim().length > 0
              ? 'Custom instructions'
              : 'None'
        }
        hint={
          <InfoHint
            topic="the thread system prompt"
            text={
              "Guidance for this conversation, added before every agent's turn. Drag a doc or thread from the sidebar to link it. Click ↳ on a linked doc to transclude it: its full content goes into the prompt at runtime, kept in sync, and shows as a scrollable block. Markdown renders as you type; use / for block commands."
            }
          />
        }
        kind="thread-system-prompt"
        draftScope={`thread-system-prompt:${threadId}`}
        savedValue={savedValue}
        loadError={loadError}
        onSave={handleSave}
      />

      <NotificationsSection threadId={threadId} />

      {nearTrimThreshold && onOpenTrim && (
        <div className={styles.contextTrimNotice} role="status">
          <span>Message history is nearing the auto-compaction threshold.</span>
          <Button variant="ghost" size="sm" onClick={onOpenTrim}>
            Trim now
          </Button>
        </div>
      )}

      <ConversationLimits threadId={threadId} />

      <CompactAllAgentsPanel threadId={threadId} />
    </Stack>
  );
};
