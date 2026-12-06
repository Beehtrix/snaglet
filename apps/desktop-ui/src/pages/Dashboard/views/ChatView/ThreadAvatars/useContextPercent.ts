import { useCallback, useEffect, useRef, useState } from 'react';
import type { WsMessage } from '@snaglet/shared/types';
import { threadsApi } from '@desktop/utils/api';
import { useWs } from '@desktop/ws/useWs';

const THREAD_EVENTS: ReadonlySet<string> = new Set([
  'socket:thread:compact:complete',
  'socket:thread:summary',
  'socket:thread:cleared',
  'socket:thread:trimmed',
]);

/**
 * An agent's context-window use in a thread, in percent, or null while
 * unknown. `modelKey` is its effective model: another model has another window.
 */
export function useContextPercent(
  threadId: string,
  agentId: string,
  modelKey: string
): number | null {
  const { addMessageListener } = useWs();
  const [percent, setPercent] = useState<number | null>(null);
  const request = useRef(0);

  const load = useCallback(() => {
    const n = ++request.current;
    threadsApi.getContextUsage(threadId, agentId).then(
      (usage) => {
        if (n === request.current) setPercent(usage.percent);
      },
      // A failed refresh keeps the last known figure.
      () => undefined
    );
  }, [threadId, agentId]);

  useEffect(() => {
    setPercent(null);
    load();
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
        load();
      }),
    [addMessageListener, threadId, agentId, load]
  );

  return percent;
}
