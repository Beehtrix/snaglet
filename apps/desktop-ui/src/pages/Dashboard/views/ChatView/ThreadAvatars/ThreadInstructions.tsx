import { useCallback, useRef, useState, type FC } from 'react';
import type { SnagletAgent } from '@snaglet/shared/types';
import { threadsApi, type ThreadParticipant } from '@desktop/utils/api';
import { InfoHint } from '../settings/InfoHint';
import { PromptEditorSection } from '../settings/PromptEditorSection';
import { OverrideTag } from './OverrideTag';
import styles from './AgentSettingsPage.module.scss';

interface ThreadInstructionsProps {
  threadId: string;
  participant: ThreadParticipant;
  agent: SnagletAgent;
  /** For a subagent helper: the orchestrator's name, when known. */
  orchestratorName?: string | null;
  onParticipantUpdated: (next: ThreadParticipant) => void;
}

/** What is added to the agent's system prompt in this thread. */
export const ThreadInstructions: FC<ThreadInstructionsProps> = ({
  threadId,
  participant,
  agent,
  orchestratorName,
  onParticipantUpdated,
}) => {
  const agentId = participant.agentId;
  const isSubagent = Boolean(agent.parentAgentId);
  const [saved, setSaved] = useState(participant.systemPromptAddendum ?? '');
  // Mirrors `saved` from the moment it changes, so a save that starts before
  // the next render still checks against the saved text.
  const savedRef = useRef(saved);
  const [conflict, setConflict] = useState<string | null>(null);

  const adoptSaved = useCallback((value: string) => {
    savedRef.current = value;
    setSaved(value);
  }, []);

  const save = useCallback(
    async (content: string): Promise<string> => {
      const baseline = savedRef.current;
      // A helper's orchestrator can edit its instructions while this page is
      // open, so the baseline is checked before writing. On a conflict the
      // editor keeps the draft and the current text becomes the baseline:
      // the next Save checks against what is shown.
      if (isSubagent) {
        const latest = (await threadsApi.listParticipants(threadId)).find(
          (row) => row.agentId === agentId
        );
        if (!latest) throw new Error('This helper is no longer in the thread. Reopen Settings.');
        if ((latest.systemPromptAddendum ?? '') !== baseline) {
          setConflict(latest.systemPromptAddendum ?? '');
          onParticipantUpdated(latest);
          adoptSaved(latest.systemPromptAddendum ?? '');
          throw new Error(
            'Instructions changed since Settings opened. Review the current instructions before saving again.'
          );
        }
      }
      const trimmed = content.trimEnd();
      const updated = await threadsApi.updateParticipantOverrides(threadId, agentId, {
        systemPromptAddendum: trimmed.length === 0 ? null : trimmed,
        ...(isSubagent ? { expectedSystemPromptAddendum: baseline || null } : {}),
      });
      onParticipantUpdated(updated);
      setConflict(null);
      adoptSaved(trimmed);
      return trimmed;
    },
    [threadId, agentId, isSubagent, onParticipantUpdated, adoptSaved]
  );

  const custom = saved.trim().length > 0;

  return (
    <PromptEditorSection
      label={isSubagent ? 'Instructions' : 'Thread instructions'}
      summary={custom ? 'Custom instructions' : 'None'}
      defaultOpen={isSubagent && custom}
      hint={
        <>
          {!isSubagent && <OverrideTag overridden={custom} />}
          <InfoHint
            topic={isSubagent ? "the subagent's instructions" : 'thread instructions'}
            text={`Added to ${agent.name || 'this agent'}'s system prompt in this thread. Drag a doc or thread from the sidebar to link it. Click ↳ on a linked doc to transclude it: its full content goes into the prompt at runtime, kept in sync, and shows as a scrollable block. Markdown renders as you type; use / for block commands.`}
          />
        </>
      }
      kind="agent-thread-prompt"
      draftScope={`agent-thread-prompt:${threadId}:${agentId}`}
      savedValue={saved}
      onSave={save}
    >
      {isSubagent && (
        <p className={styles.note}>
          Added to {agent.name}&apos;s system prompt after Snaglet&apos;s own subagent instructions,
          from its next turn. {orchestratorName ?? 'The agent that started it'} can set and change
          them too.
        </p>
      )}
      {conflict !== null && (
        <div role="alert">
          <p>
            Instructions changed elsewhere. Your draft has not been saved. Review the current
            instructions below before editing or retrying your draft.
          </p>
          <pre>{conflict || '(No instructions)'}</pre>
        </div>
      )}
    </PromptEditorSection>
  );
};
