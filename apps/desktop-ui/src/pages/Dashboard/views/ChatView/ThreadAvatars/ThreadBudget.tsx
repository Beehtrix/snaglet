import { useState, type FC } from 'react';
import { getErrorMessage } from '@snaglet/shared/utils';
import { Button, DisclosureSection } from '@desktop/components';
import { BudgetControl, type BudgetValues } from '@desktop/components/BudgetControl/BudgetControl';
import { threadsApi, type ThreadParticipant } from '@desktop/utils/api';
import { OverrideTag } from './OverrideTag';
import styles from './AgentSettingsPage.module.scss';

function threadBudget(p: ThreadParticipant): BudgetValues {
  return {
    maxToolCallsPerTurn:
      typeof p.maxToolCallsPerTurn === 'number' ? p.maxToolCallsPerTurn : undefined,
    maxDurationSeconds: typeof p.maxDurationSeconds === 'number' ? p.maxDurationSeconds : null,
  };
}

interface ThreadBudgetProps {
  threadId: string;
  participant: ThreadParticipant;
  agentName: string;
  onParticipantUpdated: (next: ThreadParticipant) => void;
}

/** The agent's per-turn limits in this thread. */
export const ThreadBudget: FC<ThreadBudgetProps> = ({
  threadId,
  participant,
  agentName,
  onParticipantUpdated,
}) => {
  const [value, setValue] = useState(() => threadBudget(participant));
  const [error, setError] = useState<string | null>(null);
  const saved = threadBudget(participant);
  const overridden = saved.maxToolCallsPerTurn !== undefined || saved.maxDurationSeconds !== null;

  // Takes the values to save rather than reading `value`: a discrete choice
  // ("Limited") saves in the event that sets the state, before it re-renders.
  const save = async (next: BudgetValues) => {
    const calls = next.maxToolCallsPerTurn;
    setError(null);
    try {
      onParticipantUpdated(
        await threadsApi.updateParticipantOverrides(threadId, participant.agentId, {
          maxToolCallsPerTurn: typeof calls === 'number' && Number.isFinite(calls) ? calls : null,
          maxDurationSeconds:
            typeof next.maxDurationSeconds === 'number' ? next.maxDurationSeconds : null,
        })
      );
    } catch (err) {
      // Show the saved limits again, not a choice that only looks as if it stuck.
      setValue(saved);
      setError(getErrorMessage(err, 'Failed to save budget'));
    }
  };

  const summary = [
    saved.maxToolCallsPerTurn !== undefined && `${saved.maxToolCallsPerTurn} tool calls per turn`,
    saved.maxDurationSeconds !== null && 'run time limited',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <DisclosureSection
      label="Budget"
      summary={summary || 'Agent defaults'}
      actions={<OverrideTag overridden={overridden} />}
    >
      <p className={styles.note}>
        Per-turn limits for {agentName} in this thread. Leave a field empty to use the agent&apos;s
        default.
      </p>
      <BudgetControl
        value={value}
        onChange={setValue}
        onCommit={(next) => void save(next)}
        onImmediateChange={(next) => void save(next)}
      />
      {overridden && (
        <Button
          variant="link"
          size="xs"
          className={styles.reset}
          onClick={() => {
            setValue({});
            void save({});
          }}
        >
          Back to default
        </Button>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </DisclosureSection>
  );
};
