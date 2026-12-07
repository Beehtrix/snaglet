import { useEffect, useMemo, useRef, useState, type FC, type KeyboardEvent } from 'react';
import type { SnagletAgent } from '@snaglet/shared/types';
import { getErrorMessage } from '@snaglet/shared/utils';
import { TextInput } from '@desktop/components';
import { agentsApi, threadsApi } from '@desktop/utils/api';
import { AvatarSurface } from './AvatarSurface';
import styles from './ThreadAvatars.module.scss';

interface AddAgentMenuProps {
  anchor: HTMLElement;
  threadId: string;
  /** Agents already in the thread, left out of the list. */
  existingAgentIds: readonly string[];
  onAdded: () => void;
  onClose: () => void;
}

function nextOptionIndex(key: string, current: number, count: number): number | null {
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowUp':
      return (current - 1 + count) % count;
    default:
      return null;
  }
}

/** The workspace's agents not yet in the thread; a pick adds it. */
export const AddAgentMenu: FC<AddAgentMenuProps> = ({
  anchor,
  threadId,
  existingAgentIds,
  onAdded,
  onClose,
}) => {
  const [agents, setAgents] = useState<SnagletAgent[] | null>(null);
  const [query, setQuery] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    let canceled = false;
    agentsApi.list().then(
      (rows) => {
        if (!canceled) setAgents(rows);
      },
      (err: unknown) => {
        if (!canceled) setError(getErrorMessage(err, 'Failed to load agents'));
      }
    );
    return () => {
      canceled = true;
    };
  }, []);

  const available = useMemo(() => {
    const excluded = new Set(existingAgentIds);
    return (agents ?? []).filter((agent) => !excluded.has(agent.id));
  }, [agents, existingAgentIds]);

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return available;
    return available.filter(
      (agent) =>
        agent.name.toLowerCase().includes(q) || (agent.role ?? '').toLowerCase().includes(q)
    );
  }, [available, query]);

  const add = async (agentId: string) => {
    if (addingId) return;
    setAddingId(agentId);
    setError(null);
    try {
      await threadsApi.addParticipant(threadId, agentId);
      onAdded();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to add agent'));
      setAddingId(null);
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const options = Array.from(listRef.current?.querySelectorAll('button') ?? []);
    if (!options.length) return;
    const current = options.indexOf(document.activeElement as HTMLButtonElement);
    const next = nextOptionIndex(event.key, current, options.length);
    if (next === null) return;
    event.preventDefault();
    options[next]?.focus();
  };

  return (
    <AvatarSurface anchor={anchor} label="Add an agent" width={300} onDismiss={onClose}>
      <div className={styles.addSearch}>
        <TextInput
          type="search"
          size="sm"
          fullWidth
          data-autofocus=""
          placeholder="Search agents"
          aria-label="Search agents"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') onListKeyDown(event);
            else if (event.key === 'Enter' && hits[0]) void add(hits[0].id);
          }}
        />
      </div>
      {error && (
        <div className={styles.addError} role="alert">
          {error}
        </div>
      )}
      {agents === null && !error && <div className={styles.addStatus}>Loading agents…</div>}
      {agents !== null && hits.length === 0 && (
        <div className={styles.addStatus}>
          {available.length === 0
            ? 'Every agent is already in this thread.'
            : 'No agents match your search.'}
        </div>
      )}
      {hits.length > 0 && (
        <ul ref={listRef} className={styles.addList} aria-label="Agents" onKeyDown={onListKeyDown}>
          {hits.map((agent) => (
            <li key={agent.id}>
              <button
                type="button"
                className={styles.addOption}
                aria-label={`Add ${agent.name}`}
                disabled={addingId !== null}
                onClick={() => void add(agent.id)}
              >
                <span className={styles.addOptionBody}>
                  <span className={styles.addOptionName}>{agent.name}</span>
                  {agent.role && <span className={styles.addOptionRole}>{agent.role}</span>}
                </span>
                <span className={styles.addOptionAction} aria-hidden>
                  {addingId === agent.id ? 'Adding…' : 'Add'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </AvatarSurface>
  );
};
