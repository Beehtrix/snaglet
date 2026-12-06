/**
 * resolveThreadHumanMemberId: a thread's human is its one human participant,
 * or, with no human participant, the one person who wrote its user messages.
 * Several people, or nobody, is null.
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const listByThread = jest.fn<(threadId: string) => Promise<unknown[]>>();
const findSoleHumanAuthorId = jest.fn<(threadId: string) => Promise<string | null>>();
const findByUser = jest.fn<(userId: string) => Promise<{ id: string } | null>>();
const ensureForUser = jest.fn<(userId: string) => Promise<{ id: string }>>();

jest.mock('@snaglet/db/tables/thread_participants', () => ({
  ThreadParticipants: { listByThread: (threadId: string) => listByThread(threadId) },
}));
jest.mock('@snaglet/db/tables/messages', () => ({
  Messages: { findSoleHumanAuthorId: (threadId: string) => findSoleHumanAuthorId(threadId) },
}));
jest.mock('@snaglet/db/tables/members', () => ({
  Members: {
    findByUser: (userId: string) => findByUser(userId),
    ensureForUser: (userId: string) => ensureForUser(userId),
  },
}));
jest.mock('@snaglet/db/tables/users', () => ({ Users: {} }));

import { resolveThreadHumanMemberId } from '@server/services/summary/threadHuman';

const THREAD = 'thread-1';
const agent = { kind: 'agent', memberId: 'member-agent-1' };
const human = (memberId: string) => ({ kind: 'user', memberId });

describe('resolveThreadHumanMemberId', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listByThread.mockResolvedValue([agent]);
    findSoleHumanAuthorId.mockResolvedValue(null);
    findByUser.mockResolvedValue(null);
    ensureForUser.mockResolvedValue({ id: 'member-created' });
  });

  it('returns the single human participant without reading the messages', async () => {
    listByThread.mockResolvedValue([agent, human('member-user-1')]);

    expect(await resolveThreadHumanMemberId(THREAD)).toBe('member-user-1');
    expect(findSoleHumanAuthorId).not.toHaveBeenCalled();
  });

  it('returns null for several human participants, whoever wrote the messages', async () => {
    listByThread.mockResolvedValue([human('member-a'), human('member-b')]);
    findSoleHumanAuthorId.mockResolvedValue('user-a');

    expect(await resolveThreadHumanMemberId(THREAD)).toBeNull();
    expect(findSoleHumanAuthorId).not.toHaveBeenCalled();
  });

  it('falls back to the one person who wrote the user messages', async () => {
    findSoleHumanAuthorId.mockResolvedValue('user-1');
    findByUser.mockResolvedValue({ id: 'member-user-1' });

    expect(await resolveThreadHumanMemberId(THREAD)).toBe('member-user-1');
    expect(findSoleHumanAuthorId).toHaveBeenCalledWith(THREAD);
    expect(findByUser).toHaveBeenCalledWith('user-1');
    expect(ensureForUser).not.toHaveBeenCalled();
  });

  it('creates the member row of an author who has none yet', async () => {
    findSoleHumanAuthorId.mockResolvedValue('user-1');

    expect(await resolveThreadHumanMemberId(THREAD)).toBe('member-created');
    expect(ensureForUser).toHaveBeenCalledWith('user-1');
  });

  it('returns null when the messages have no single human author', async () => {
    expect(await resolveThreadHumanMemberId(THREAD)).toBeNull();
    expect(findByUser).not.toHaveBeenCalled();
  });
});
