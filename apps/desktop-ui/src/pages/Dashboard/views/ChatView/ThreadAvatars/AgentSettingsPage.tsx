import { useId, useState, type FC } from 'react';
import { Button } from '@desktop/components';
import { LeafToggle } from '@desktop/components/Icons';
import { threadsApi, type ThreadParticipant } from '@desktop/utils/api';
import { AgentDetail } from '../settings/AgentDetail';
import type { AgentEntry } from '../settings/settings-types';
import { ContextUse } from './ContextUse';
import { ModelChoice, useSaving, type ModelRef } from './ModelChoice';
import { SummaryModel } from './SummaryModel';
import { useContextUsage } from './useContextUsage';
import styles from './AgentSettingsPage.module.scss';

interface AgentSettingsPageProps {
  threadId: string;
  entry: AgentEntry;
  compacting: boolean;
  /** False hides "Remove from thread" (a DM's membership is fixed). */
  canRemove: boolean;
  onParticipantUpdated: (next: ThreadParticipant) => void;
  onParticipantRemoved: (agentId: string) => void;
}

/**
 * The first page of an agent's popover: its context use, its model and its
 * summary model in this thread, with the rest of its thread settings under
 * "More settings".
 */
export const AgentSettingsPage: FC<AgentSettingsPageProps> = ({
  threadId,
  entry,
  compacting,
  canRemove,
  onParticipantUpdated,
  onParticipantRemoved,
}) => {
  const { participant, agent } = entry;
  const agentId = participant.agentId;
  const providerId = participant.providerId ?? agent?.provider ?? null;
  const modelId = participant.modelId ?? agent?.modelId ?? null;
  const usage = useContextUsage(threadId, agentId, `${providerId ?? ''}/${modelId ?? ''}`);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();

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

  const detail = (
    <AgentDetail
      entry={entry}
      threadId={threadId}
      onParticipantUpdated={onParticipantUpdated}
      onParticipantRemoved={onParticipantRemoved}
      canRemove={canRemove}
    />
  );
  if (!agent) return detail;

  const modelChanged =
    participant.providerId != null ||
    participant.modelId != null ||
    participant.credentialId != null;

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
          className={styles.moreToggle}
          aria-expanded={moreOpen}
          aria-controls={moreId}
          onClick={() => setMoreOpen((value) => !value)}
        >
          <LeafToggle open={moreOpen} className={styles.leaf} />
          More settings
        </button>
        {moreOpen && <div id={moreId}>{detail}</div>}
      </div>
    </>
  );
};
