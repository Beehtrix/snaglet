import { useCallback, useMemo, type FC } from 'react';
import type { SnagletAgent, ToolAccessConfig, ToolAccessMode } from '@snaglet/shared/types';
import { Button, DisclosureSection } from '@desktop/components';
import { ToolAccessEditor } from '@desktop/components/ToolAccessEditor';
import { toolAccessOf, useToolOptions } from '@desktop/hooks/useToolOptions';
import { threadsApi, type ThreadParticipant } from '@desktop/utils/api';
import { isToolAccessEqual } from '@desktop/utils/threadPaneUtils';
import { useSaving } from './ModelChoice';
import { OverrideTag } from './OverrideTag';
import styles from './AgentSettingsPage.module.scss';

const MODE_LABELS: Record<ToolAccessMode, string> = {
  all: 'All tools',
  allow_list: 'Only these',
  deny_list: 'All except',
};

function threadToolAccess(p: ThreadParticipant): ToolAccessConfig | null {
  if (!p.toolAccessMode) return null;
  return {
    mode: p.toolAccessMode as ToolAccessMode,
    allowList: Array.isArray(p.toolAccessAllowList) ? p.toolAccessAllowList : [],
    denyList: Array.isArray(p.toolAccessDenyList) ? p.toolAccessDenyList : [],
  };
}

interface ToolPermissionsProps {
  threadId: string;
  participant: ThreadParticipant;
  agent: SnagletAgent;
  onParticipantUpdated: (next: ThreadParticipant) => void;
}

/** Which tools the agent may call in this thread. */
export const ToolPermissions: FC<ToolPermissionsProps> = ({
  threadId,
  participant,
  agent,
  onParticipantUpdated,
}) => {
  const agentId = participant.agentId;
  const tools = useToolOptions();
  const agentDefault = useMemo(
    () => toolAccessOf(agent),
    [agent.toolAccessMode, agent.toolAccessAllowList, agent.toolAccessDenyList]
  );
  const override = useMemo(() => threadToolAccess(participant), [participant]);
  const inEffect = override ?? agentDefault;

  // Saving the agent's own access clears the thread's override.
  const save = useCallback(
    async (next: ToolAccessConfig) => {
      onParticipantUpdated(
        await threadsApi.updateParticipantOverrides(
          threadId,
          agentId,
          isToolAccessEqual(next, agentDefault)
            ? { toolAccessMode: null, toolAccessAllowList: null, toolAccessDenyList: null }
            : {
                toolAccessMode: next.mode,
                toolAccessAllowList: next.allowList,
                toolAccessDenyList: next.denyList,
              }
        )
      );
    },
    [threadId, agentId, agentDefault, onParticipantUpdated]
  );
  const reset = useSaving<void>(() => save(agentDefault));

  const listed = inEffect.mode === 'allow_list' ? inEffect.allowList : inEffect.denyList;

  return (
    <DisclosureSection
      label="Tool permissions"
      summary={
        inEffect.mode === 'all'
          ? MODE_LABELS.all
          : `${MODE_LABELS[inEffect.mode]}: ${listed.length}`
      }
      actions={<OverrideTag overridden={override !== null} />}
    >
      <ToolAccessEditor value={inEffect} tools={tools} onSave={save} modeLabels={MODE_LABELS} />
      {override !== null && (
        <Button
          variant="link"
          size="xs"
          className={styles.reset}
          disabled={reset.saving}
          onClick={() => void reset.run()}
        >
          Back to default
        </Button>
      )}
      {reset.error && (
        <p className={styles.error} role="alert">
          {reset.error}
        </p>
      )}
    </DisclosureSection>
  );
};
