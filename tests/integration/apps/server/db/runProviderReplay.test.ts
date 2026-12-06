import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { getDb, Agents, Threads, Runs } from '@snaglet/db';
import {
  readProviderReplay,
  responseContentHash,
} from '@server/services/ProviderChatService/responsesReplay';
import { toResponsesInputItems } from '@server/services/ProviderChatService/providers/shared/responses-api';
import { createToolNameSanitizer } from '@server/services/ProviderChatService/providers/shared/toolNameSanitizer';
import { renderRunForAgent } from '@server/services/SocketService/handlers/chatPhases/replayAssembly';

const threadId = 'thread-provider-replay-test';
const agentId = 'agent-provider-replay-test';
const runId = 'run-provider-replay-test';
async function cleanup(): Promise<void> {
  await Runs.deleteByThread(threadId);
  await getDb().query('DELETE FROM nodes WHERE id = ANY($1::text[])', [[threadId, agentId]]);
}
describe('Private native provider replay storage', () => {
  beforeAll(async () => {
    await cleanup();
    await Agents.create({ id: agentId, name: 'Test Replay Agent' });
    await Threads.create({ id: threadId, title: 'Test Replay' });
    await Runs.create({ id: runId, threadId, agentId, providerId: 'openai', model: 'test-model' });
  });
  afterAll(cleanup);

  it('upserts private replay, reloads it without reconstruction, and cascades its deletion', async () => {
    await Runs.saveProviderReplay(runId, [{ role: 'user', content: 'initial snapshot' }]);
    const snapshot = [
      {
        role: 'assistant' as const,
        content: 'Test response',
        responses: {
          provider: 'openai',
          model: 'test-model',
          credentialId: null,
          contentHash: responseContentHash('Test response'),
          reasoningTokens: 12,
          items: [
            {
              type: 'reasoning',
              id: 'rs_test',
              encrypted_content: 'opaque-test-state',
              summary: [],
            },
          ],
        },
      },
    ];
    await Runs.saveProviderReplay(runId, snapshot);
    await Runs.markCompleted(runId);
    const runs = await Runs.listByThreadId(threadId);
    const reloaded = readProviderReplay(runs[0].providerReplay);
    expect(reloaded).toEqual(snapshot);
    if (!reloaded) throw new Error('Expected persisted provider replay');
    expect(
      toResponsesInputItems(reloaded[0], createToolNameSanitizer(), {
        provider: 'openai',
        model: 'test-model',
        credentialId: null,
      })
    ).toEqual(snapshot[0].responses.items);
    expect(
      renderRunForAgent(agentId, agentId, [], [], { status: 'completed', providerReplay: reloaded })
    ).toEqual(snapshot);
    expect(await Runs.findById(runId)).not.toHaveProperty('providerReplay');
    const count = await getDb().query(
      'SELECT count(*)::int AS count FROM run_provider_replays WHERE run_id = $1',
      [runId]
    );
    expect(count.rows[0].count).toBe(1);
    await Runs.deleteByThread(threadId);
    const deleted = await getDb().query(
      'SELECT count(*)::int AS count FROM run_provider_replays WHERE run_id = $1',
      [runId]
    );
    expect(deleted.rows[0].count).toBe(0);
  });
});
