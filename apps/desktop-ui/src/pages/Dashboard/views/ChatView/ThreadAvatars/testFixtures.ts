import type { SnagletAgent } from '@snaglet/shared/types';
import type { ThreadParticipant } from '@desktop/utils/api';

export const THREAD_ID = 'thread-1111111111111-aaaaaaaaa';
const CREATED_AT = '2026-01-01T00:00:00.000Z';

export function testAgent(
  over: Partial<SnagletAgent> & Pick<SnagletAgent, 'id' | 'name'>
): SnagletAgent {
  return {
    provider: 'provider-a',
    modelId: 'model-a',
    credentialId: null,
    systemPrompt: '',
    rawSystemPrompt: null,
    toolAccessMode: null,
    toolAccessAllowList: null,
    toolAccessDenyList: null,
    mcpServers: null,
    toolOverrides: null,
    maxToolCallsPerTurn: null,
    maxDurationSeconds: null,
    fallbacks: null,
    disableModelFallback: false,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    archived: false,
    archivedAt: null,
    ...over,
  };
}

export function testParticipant(
  agentId: string,
  over: Partial<ThreadParticipant> = {}
): ThreadParticipant {
  return {
    id: `participant-${agentId}`,
    threadId: THREAD_ID,
    memberId: `member-${agentId}`,
    kind: 'agent',
    agentId,
    role: 'assistant',
    credentialId: null,
    providerId: null,
    modelId: null,
    addedAt: CREATED_AT,
    systemPromptAddendum: null,
    toolAccessMode: null,
    toolAccessAllowList: null,
    toolAccessDenyList: null,
    toolOverrides: null,
    maxToolCallsPerTurn: null,
    maxDurationSeconds: null,
    autoRespond: true,
    disableFallback: false,
    ...over,
  };
}
