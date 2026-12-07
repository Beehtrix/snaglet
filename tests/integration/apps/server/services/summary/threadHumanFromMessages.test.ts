/**
 * The thread's human against the real database. A thread made in the app has
 * no participant row for its human, so the human is the one person who wrote
 * its user messages; a fact about them extracted at compaction is saved for
 * them, listed for the thread and in the search scope. Anything that leaves
 * the author unclear (two people, an external sender, no human message)
 * resolves to nobody.
 */

import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { Agents, Members, Messages, ThreadParticipants, Threads, Users, getDb } from '@snaglet/db';

const generateUtilityText = jest.fn<() => Promise<string>>();

jest.mock('@server/services/summary/UtilityModelResolver', () => ({
  resolveUtilityModel: async () => ({
    ok: true,
    model: {
      providerId: 'test-provider',
      modelId: 'test-model',
      credentialId: null,
      isLocal: true,
      maxInputChars: 60_000,
      timeoutMs: 60_000,
      source: 'own-model',
    },
  }),
}));
jest.mock('@server/services/summary/generateUtilityText', () => ({
  generateUtilityText: () => generateUtilityText(),
}));

import { memoryService } from '@server/services/MemoryService';
import { extractMemoriesFromCompaction } from '@server/services/summary/memoryExtraction';
import { resolveThreadHumanMemberId } from '@server/services/summary/threadHuman';
import { resolveMemorySearchScope } from '@server/services/ToolService/handlers/search/workspaceSearch/memoryScope';

const PREFIX = `thread-human-${Date.now()}`;
const AGENT_ID = `agent-${PREFIX}`;
const threadIds: string[] = [];
let userA: string;
let userB: string;
let memberA: string;
let memberB: string;
let sequence = 0;

async function makeThread(label: string): Promise<string> {
  const id = `thread-${PREFIX}-${label}`;
  await Threads.create({ id, title: `${PREFIX} ${label}` });
  await ThreadParticipants.addParticipant({ threadId: id, agentId: AGENT_ID });
  threadIds.push(id);
  return id;
}

async function userMessage(
  threadId: string,
  userId: string,
  extra: { metadata?: Record<string, unknown>; externalSenderLabel?: string } = {}
): Promise<string> {
  sequence += 1;
  const id = `message-${PREFIX}-${sequence}`;
  await Messages.create({
    id,
    threadId,
    role: 'user',
    content: `message ${sequence}`,
    userId,
    ...extra,
  });
  return id;
}

async function agentMessage(threadId: string): Promise<void> {
  sequence += 1;
  await Messages.create({
    id: `message-${PREFIX}-${sequence}`,
    threadId,
    role: 'assistant',
    content: `reply ${sequence}`,
    agentId: AGENT_ID,
  });
}

describe('the thread human, from who wrote its messages (real DB)', () => {
  beforeAll(async () => {
    await Agents.create({ id: AGENT_ID, name: `${PREFIX} agent` });
    const [a, b] = await Promise.all(
      ['a', 'b'].map((suffix) =>
        Users.upsertUser({
          email: `${PREFIX}-${suffix}@example.com`,
          name: `${PREFIX} user ${suffix}`,
          authProvider: 'test',
          authProviderId: `${PREFIX}-${suffix}`,
        })
      )
    );
    userA = a!.id;
    userB = b!.id;
    memberA = (await Members.findByUser(userA))!.id;
    memberB = (await Members.findByUser(userB))!.id;
  });

  afterAll(async () => {
    const pool = getDb();
    await pool.query(`DELETE FROM public.memories WHERE source_thread_id = ANY($1)`, [threadIds]);
    await pool.query(`DELETE FROM public.messages WHERE thread_id = ANY($1)`, [threadIds]);
    await pool.query(`DELETE FROM public.threads WHERE id = ANY($1)`, [threadIds]);
    await pool.query(`DELETE FROM public.agents WHERE id = $1`, [AGENT_ID]);
    await pool.query(`DELETE FROM public.users WHERE id = ANY($1)`, [[userA, userB]]);
    await pool.query(`DELETE FROM public.nodes WHERE id LIKE $1`, [`%${PREFIX}%`]);
  });

  it('saves a fact about the human in a thread with no human participant row', async () => {
    const threadId = await makeThread('solo');
    const first = await userMessage(threadId, userA);
    await agentMessage(threadId);
    const second = await userMessage(threadId, userA);
    generateUtilityText.mockResolvedValue(
      JSON.stringify([
        {
          key: 'user.short-reports',
          content: 'Test User prefers short reports.',
          scope: 'member',
          kind: 'user',
        },
      ])
    );

    const result = await extractMemoriesFromCompaction({
      threadId,
      agentId: AGENT_ID,
      foldedUnitIds: [first, second],
    });

    expect(result).toEqual({ saved: 1, proposed: 0, duplicates: 0, dropped: 0 });
    const listed = await memoryService.list(AGENT_ID, { threadId });
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      memberId: memberA,
      agentId: null,
      key: 'user.short-reports',
      status: 'active',
    });
    expect(await resolveMemorySearchScope({ agentId: AGENT_ID, threadId })).toEqual({
      agentId: AGENT_ID,
      memberId: memberA,
    });
  });

  it('ignores automation prompts and event rows when finding the author', async () => {
    const threadId = await makeThread('automation');
    await userMessage(threadId, userA);
    await userMessage(threadId, userB, { metadata: { automation: { id: 'automation-1' } } });
    await Messages.createEvent({ threadId, content: 'event', eventKind: 'test_event' });

    expect(await resolveThreadHumanMemberId(threadId)).toBe(memberA);
  });

  it('resolves to nobody when two people wrote in the thread', async () => {
    const threadId = await makeThread('two-people');
    const first = await userMessage(threadId, userA);
    const second = await userMessage(threadId, userB);
    generateUtilityText.mockResolvedValue(
      JSON.stringify([
        { key: 'user.fact', content: 'A fact about someone.', scope: 'member', kind: 'user' },
      ])
    );

    const result = await extractMemoriesFromCompaction({
      threadId,
      agentId: AGENT_ID,
      foldedUnitIds: [first, second],
    });

    expect(result).toEqual({ saved: 0, proposed: 0, duplicates: 0, dropped: 1 });
    expect(await memoryService.list(AGENT_ID, { threadId })).toEqual([]);
    expect(await resolveMemorySearchScope({ agentId: AGENT_ID, threadId })).toEqual({
      agentId: AGENT_ID,
      memberId: null,
    });
  });

  it.each([
    ['an external caller', { metadata: { externalSender: { memberId: 'm', name: 'Client' } } }],
    ['an unresolved sender label', { externalSenderLabel: 'ci-script' }],
  ])('resolves to nobody when %s also wrote in the thread', async (label, extra) => {
    const threadId = await makeThread(label.replace(/\s+/g, '-'));
    await userMessage(threadId, userA);
    await userMessage(threadId, userA, extra);

    expect(await resolveThreadHumanMemberId(threadId)).toBeNull();
  });

  it('resolves to nobody when no human wrote in the thread', async () => {
    const threadId = await makeThread('no-human');
    await agentMessage(threadId);
    await userMessage(threadId, userA, { metadata: { automation: { id: 'automation-1' } } });
    await Messages.createEvent({ threadId, content: 'event', eventKind: 'test_event' });

    expect(await resolveThreadHumanMemberId(threadId)).toBeNull();
  });

  it('keeps the human participant when the thread has one, whoever wrote', async () => {
    const threadId = await makeThread('participant');
    await ThreadParticipants.addUserParticipant({ threadId, userId: userB });
    await userMessage(threadId, userA);

    expect(await resolveThreadHumanMemberId(threadId)).toBe(memberB);
  });

  it('resolves to nobody when the thread has two human participants', async () => {
    const threadId = await makeThread('two-participants');
    await ThreadParticipants.addUserParticipant({ threadId, userId: userA });
    await ThreadParticipants.addUserParticipant({ threadId, userId: userB });
    await userMessage(threadId, userA);

    expect(await resolveThreadHumanMemberId(threadId)).toBeNull();
  });
});
