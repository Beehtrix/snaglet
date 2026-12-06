/**
 * Shared local types for a thread's per-agent settings (ThreadAvatars,
 * AgentDetail, CompactAllAgentsPanel).
 */
import type { SnagletAgent } from '@snaglet/shared/types';
import type { ThreadParticipant } from '@desktop/utils/api';

export interface AgentEntry {
  participant: ThreadParticipant;
  agent: SnagletAgent | null;
  /** For a subagent helper: the orchestrator's name, when known. */
  orchestratorName?: string | null;
}
