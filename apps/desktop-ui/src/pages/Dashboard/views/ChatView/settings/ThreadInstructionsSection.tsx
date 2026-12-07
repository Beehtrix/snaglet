import { useCallback, useEffect, useState, type FC } from 'react';
import { threadsApi } from '@desktop/utils/api';
import { getErrorMessage } from '@snaglet/shared/utils';
import { InfoHint } from './InfoHint';
import { PromptEditorSection } from './PromptEditorSection';

interface ThreadInstructionsSectionProps {
  threadId: string;
}

/** The thread's instructions (its system prompt), given to every agent in it. */
export const ThreadInstructionsSection: FC<ThreadInstructionsSectionProps> = ({ threadId }) => {
  const [savedValue, setSavedValue] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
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

  const handleSave = useCallback(
    async (next: string): Promise<string> => {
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
    <PromptEditorSection
      label="Thread instructions"
      summary={savedValue === null ? undefined : savedValue.trim().length > 0 ? 'Custom' : 'None'}
      hint={
        <InfoHint
          topic="the thread instructions"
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
  );
};
