import { useCallback, useEffect, useMemo, useState } from 'react';
import { defaultPillSelection, type SpeakerMessage } from './pillSelection';

export interface VoiceTargets {
  participantAgentIds: string[];
  selectedAgentIds: string[];
  toggleAgent: (agentId: string) => void;
  agentName: (agentId: string) => string;
}

export interface VoiceTargetsInput {
  threadId: string;
  messages: ReadonlyArray<SpeakerMessage>;
  participantAgentIds: string[];
  agentNameById: Map<string, string>;
}

/**
 * Which agents a spoken message is addressed to in this thread.
 *
 * Until the user changes a pill, the selection follows the last participating
 * agent who spoke. Once touched, it stays user-controlled and only drops
 * agents that leave the thread. An empty selection sends no targets, and the
 * server applies its own default.
 */
export function useVoiceTargets({
  threadId,
  messages,
  participantAgentIds,
  agentNameById,
}: VoiceTargetsInput): VoiceTargets {
  const participantsKey = participantAgentIds.join(',');
  const defaultSelection = useMemo(
    () => defaultPillSelection(messages, participantAgentIds),
    [messages, participantAgentIds]
  );
  const [touched, setTouched] = useState(false);
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>(defaultSelection);

  useEffect(() => {
    setTouched(false);
  }, [threadId]);

  useEffect(() => {
    if (!touched) setSelectedAgentIds(defaultSelection);
  }, [defaultSelection, touched]);

  useEffect(() => {
    setSelectedAgentIds((previous) =>
      previous.filter((agentId) => participantAgentIds.includes(agentId))
    );
  }, [participantsKey]);

  const toggleAgent = useCallback(
    (agentId: string) => {
      if (!participantAgentIds.includes(agentId)) return;
      setTouched(true);
      setSelectedAgentIds((previous) =>
        previous.includes(agentId)
          ? previous.filter((selectedId) => selectedId !== agentId)
          : [...previous, agentId]
      );
    },
    [participantAgentIds]
  );

  const agentName = useCallback(
    (agentId: string) => agentNameById.get(agentId) ?? agentId.slice(0, 8),
    [agentNameById]
  );

  return useMemo(
    () => ({ participantAgentIds, selectedAgentIds, toggleAgent, agentName }),
    [participantAgentIds, selectedAgentIds, toggleAgent, agentName]
  );
}
