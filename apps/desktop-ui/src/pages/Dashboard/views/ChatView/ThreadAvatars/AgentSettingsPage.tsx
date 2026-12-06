import { useState, type FC } from 'react';
import { Button } from '@desktop/components';
import { threadsApi, type ThreadParticipant } from '@desktop/utils/api';
import type { AgentEntry } from '../settings/settings-types';
import { ContextUse } from './ContextUse';
import { ModelChoice, useSaving, type ModelRef } from './ModelChoice';
import { MoreSettingsPage } from './MoreSettingsPage';
import { SummaryModel } from './SummaryModel';
import { useContextUsage } from './useContextUsage';
import styles from './AgentSettingsPage.module.scss';

interface AgentSettingsPageProps {
  threadId: string;
  entry: AgentEntry;
  compacting: boolean;
  onParticipantUpdated: (next: ThreadParticipant) => void;
}

/**
 * The first page of an agent's popover: its context use, its model and its
 * summary model in this thread. "More settings" swaps it for the second page.
 */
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

  const model = useSaving(async (next: ModelRef | null) => {
    onParticipantUpdated(
      await threadsApi.setParticipantModel(
        threadId,
        agentId,
        next
          ? { ...next, disableFallback: participant.disableFallback }
          : { providerId: null, modelId: null, credentialId: null, disableFallback: false }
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

  const isSubagent = Boolean(agent.parentAgentId);
  const overridden = [
    Boolean(participant.systemPromptAddendum?.trim()),
    Boolean(participant.toolAccessMode),
    participant.maxToolCallsPerTurn != null || participant.maxDurationSeconds != null,
  ].filter(Boolean).length;

  return (
    <>
      <ContextUse threadId={threadId} agentId={agentId} usage={usage} compacting={compacting} />
      <div className={styles.block}>
        <ModelChoice
          label="Model"
          value={{
            providerId,
            modelId,
            credentialId: participant.credentialId ?? agent.credentialId ?? null,
          }}
          disabled={model.saving}
          onPick={(next) => void model.run(next)}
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
          <span className={styles.note}>
            {isSubagent
              ? 'Instructions, budget'
              : overridden > 0
                ? `${overridden} overridden`
                : 'Instructions, tools, budget'}
          </span>
          <span aria-hidden>›</span>
        </button>
      </div>
    </>
  );
};
