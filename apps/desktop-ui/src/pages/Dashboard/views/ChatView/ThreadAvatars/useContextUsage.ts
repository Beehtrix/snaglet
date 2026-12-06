import { useCallback, useEffect, useRef, useState } from 'react';
import type { WsMessage } from '@snaglet/shared/types';
import { threadsApi, type ThreadContextUsage } from '@desktop/utils/api';
import { useWs } from '@desktop/ws/useWs';

/** At this share of the context window the ring and the bar turn to the warning colour. */
export const CONTEXT_WARNING_PERCENT = 80;

const THREAD_EVENTS: ReadonlySet<string> = new Set([
  'socket:thread:compact:complete',
  'socket:thread:summary',
  'socket:thread:cleared',
  'socket:thread:trimmed',
]);

// A new summary counts at once, even while the thread is still under the
// auto-compaction threshold: otherwise a compaction would change no figure.
const SUMMARY_EVENTS: ReadonlySet<string> = new Set([
  'socket:thread:compact:complete',
  'socket:thread:summary',
]);

/**
 * An agent's context-window use in a thread, or null while unknown.
 * `modelKey` is its effective model: another model has another window.
 */
export function useContextUsage(
  threadId: string,
  agentId: string,
  modelKey: string
): ThreadContextUsage | null {
  const { addMessageListener } = useWs();
  const [usage, setUsage] = useState<ThreadContextUsage | null>(null);
  const request = useRef(0);

  const load = useCallback(
    (applySummary: boolean) => {
      const n = ++request.current;
      const read = applySummary
        ? threadsApi.getContextUsage(threadId, agentId, { applySummary: 'force' })
        : threadsApi.getContextUsage(threadId, agentId);
      read.then(
        (next) => {
          if (n === request.current) setUsage(next);
        },
        // A failed refresh keeps the last known figures.
        () => undefined
      );
    },
    [threadId, agentId]
  );

  useEffect(() => {
    setUsage(null);
    load(false);
    return () => {
      request.current += 1;
    };
  }, [load, modelKey]);

  useEffect(
    () =>
      addMessageListener((raw: WsMessage) => {
        const payload = raw.payload as { threadId?: string; agentId?: string | null } | undefined;
        const forThread =
          raw.type === 'socket:done'
            ? raw.channel === threadId
            : THREAD_EVENTS.has(raw.type) && payload?.threadId === threadId;
        if (!forThread) return;
        if (payload?.agentId != null && payload.agentId !== agentId) return;
        load(SUMMARY_EVENTS.has(raw.type));
      }),
    [addMessageListener, threadId, agentId, load]
  );

  return usage;
}
