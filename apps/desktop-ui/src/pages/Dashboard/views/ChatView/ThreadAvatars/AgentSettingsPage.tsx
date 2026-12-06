import { useState, type FC } from 'react';
import { Button } from '@desktop/components';
import { AgentModelEditor, type AgentModelEditorValue } from '@desktop/components/AgentModelEditor';
import { threadsApi, type ThreadParticipant } from '@desktop/utils/api';
import type { AgentEntry } from '../settings/settings-types';
import { ContextUse } from './ContextUse';
import { MoreSettingsPage } from './MoreSettingsPage';
import { SummaryModel } from './SummaryModel';
import { useContextUsage } from './useContextUsage';
import { useSaving } from './useSaving';
import styles from './AgentSettingsPage.module.scss';

interface AgentSettingsPageProps {
  threadId: string;
  entry: AgentEntry;
  compacting: boolean;
  onParticipantUpdated: (next: ThreadParticipant) => void;
}

/** The first page of an agent's popover; "More settings" swaps it for the second. */
export const AgentSettingsPage: FC<AgentSettingsPageProps> = ({
  threadId,
  entry,
  compacting,
  onParticipantUpdated,
}) => {
  const { participant, agent } = entry;
  const agentId = participant.agentId;
  const providerId = participant.providerId ?? agent?.provider ?? null;
  const modelId = participant.modelId ?? agent?.modelId ?? null;
  const usage = useContextUsage(threadId, agentId, `${providerId ?? ''}/${modelId ?? ''}`);
  // `returned` is `main` with focus put back on the row that led away.
  const [page, setPage] = useState<'main' | 'more' | 'returned'>('main');

  const model = useSaving(async (next: AgentModelEditorValue | null) => {
    onParticipantUpdated(
      await threadsApi.setParticipantModel(
        threadId,
        agentId,
        next ?? { providerId: null, modelId: null, credentialId: null, disableFallback: false }
      )
    );
  });

  if (!agent) {
    return (
      <p className={styles.missing}>
        Agent record not found for participant <code>{agentId}</code>. The agent may have been
        deleted while still in this thread.
      </p>
    );
  }
  if (page === 'more') {
    return (
      <MoreSettingsPage
        threadId={threadId}
        participant={participant}
        agent={agent}
        orchestratorName={entry.orchestratorName}
        onParticipantUpdated={onParticipantUpdated}
        onBack={() => setPage('returned')}
      />
    );
  }

  const modelChanged =
    participant.providerId != null ||
    participant.modelId != null ||
    participant.credentialId != null;

  const overridden = [
    Boolean(participant.systemPromptAddendum?.trim()),
    Boolean(participant.toolAccessMode),
    participant.maxToolCallsPerTurn != null || participant.maxDurationSeconds != null,
  ].filter(Boolean).length;
  let moreNote = 'Instructions, tools, budget';
  if (agent.parentAgentId) moreNote = 'Instructions, budget';
  else if (overridden > 0) moreNote = `${overridden} overridden`;

  return (
    <>
      <ContextUse threadId={threadId} agentId={agentId} usage={usage} compacting={compacting} />
      <div className={styles.block}>
        <AgentModelEditor
          compact={{ label: 'Model' }}
          value={{
            providerId,
            modelId,
            credentialId: participant.credentialId ?? agent.credentialId ?? null,
            disableFallback: participant.disableFallback,
          }}
          disabled={model.saving}
          onSave={model.run}
        />
        <div className={styles.modelNote}>
          <span>{modelChanged ? 'Changed for this thread' : 'Agent default'}</span>
          {modelChanged && (
            <Button
              variant="link"
              size="xs"
              disabled={model.saving}
              onClick={() => void model.run(null)}
            >
              Back to default
            </Button>
          )}
        </div>
        {model.error && (
          <p className={styles.error} role="alert">
            {model.error}
          </p>
        )}
      </div>
      <SummaryModel threadId={threadId} agentId={agentId} chatModel={{ providerId, modelId }} />
      <div className={styles.block}>
        <button
          type="button"
          className={styles.moreRow}
          autoFocus={page === 'returned'}
          onClick={() => setPage('more')}
        >
          <span className={styles.moreLabel}>More settings</span>
          <span className={styles.note}>{moreNote}</span>
          <span aria-hidden>›</span>
        </button>
      </div>
    </>
  );
};
