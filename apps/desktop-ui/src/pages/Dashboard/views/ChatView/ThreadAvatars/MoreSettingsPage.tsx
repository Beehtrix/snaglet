import type { FC } from 'react';
import type { SnagletAgent } from '@snaglet/shared/types';
import { Button } from '@desktop/components';
import { ThreadSkillsSection } from '@desktop/features/skills';
import type { ThreadParticipant } from '@desktop/utils/api';
import { ThreadBudget } from './ThreadBudget';
import { ThreadInstructions } from './ThreadInstructions';
import { ToolPermissions } from './ToolPermissions';
import styles from './AgentSettingsPage.module.scss';

interface MoreSettingsPageProps {
  threadId: string;
  participant: ThreadParticipant;
  agent: SnagletAgent;
  orchestratorName?: string | null;
  onParticipantUpdated: (next: ThreadParticipant) => void;
  onBack: () => void;
}

/**
 * The second page of an agent's popover: its instructions, tool permissions,
 * budget and skills in this thread, each beside the agent's own default.
 */
export const MoreSettingsPage: FC<MoreSettingsPageProps> = ({
  threadId,
  participant,
  agent,
  orchestratorName,
  onParticipantUpdated,
  onBack,
}) => (
  <div className={styles.more}>
    <div className={styles.moreHead}>
      <Button variant="ghost" size="sm" autoFocus onClick={onBack}>
        <span aria-hidden>‹ </span>Back
      </Button>
      <h4 className={styles.moreTitle}>More settings</h4>
    </div>
    <ThreadInstructions
      threadId={threadId}
      participant={participant}
      agent={agent}
      orchestratorName={orchestratorName}
      onParticipantUpdated={onParticipantUpdated}
    />
    {!agent.parentAgentId && (
      <ToolPermissions
        threadId={threadId}
        participant={participant}
        agent={agent}
        onParticipantUpdated={onParticipantUpdated}
      />
    )}
    <ThreadBudget
      threadId={threadId}
      participant={participant}
      agentName={agent.name}
      onParticipantUpdated={onParticipantUpdated}
    />
    <ThreadSkillsSection threadId={threadId} agentId={participant.agentId} agentName={agent.name} />
  </div>
);
