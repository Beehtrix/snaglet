import { useCallback, useEffect, useState, type FC } from 'react';
import { threadsApi } from '@desktop/utils/api';
import { Section, Segmented } from '@desktop/components';
import styles from './ChatSettings.module.scss';
import { getErrorMessage } from '@snaglet/shared/utils';

type DispatchMode = 'all' | 'mentioned';

const ROUTING_OPTIONS: Array<{
  value: DispatchMode;
  label: string;
  description: string;
}> = [
  {
    value: 'all',
    label: 'Everyone',
    description: 'Every agent replies in parallel every turn: fastest but noisiest.',
  },
  {
    value: 'mentioned',
    label: '@mention only',
    description: 'Only agents that you or another agent @mentions reply.',
  },
];

interface RoutingSectionProps {
  threadId: string;
}

export const RoutingSection: FC<RoutingSectionProps> = ({ threadId }) => {
  const [mode, setMode] = useState<DispatchMode | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    let canceled = false;
    setLoading(true);
    setError(null);
    setSavedAt(null);
    setMode(null);
    threadsApi
      .get(threadId)
      .then((thread) => {
        if (canceled) return;
        setMode(thread.dispatchMode ?? 'all');
      })
      .catch((err) => {
        if (!canceled) setError(getErrorMessage(err, 'Failed to load thread'));
      })
      .finally(() => {
        if (!canceled) setLoading(false);
      });
    return () => {
      canceled = true;
    };
  }, [threadId]);

  // Auto-dismiss the "Saved" indicator so it doesn't linger.
  useEffect(() => {
    if (savedAt === null) return;
    const t = window.setTimeout(() => setSavedAt(null), 1800);
    return () => window.clearTimeout(t);
  }, [savedAt]);

  const handleModeSelect = useCallback(
    async (next: DispatchMode) => {
      if (next === mode || saving) return;
      const previous = mode;
      setMode(next); // optimistic
      setSaving(true);
      setError(null);
      try {
        const updated = await threadsApi.updateDispatchMode(threadId, next);
        setMode(updated.dispatchMode ?? next);
        setSavedAt(Date.now());
      } catch (err) {
        setMode(previous);
        setError(getErrorMessage(err, 'Save failed'));
      } finally {
        setSaving(false);
      }
    },
    [mode, saving, threadId]
  );

  return (
    <Section label="Who replies">
      {/* After a failed load there is no mode to show; the error below
          explains it rather than a "Loading…" that never ends. */}
      {loading ? (
        <p className={styles.sectionDescription}>Loading…</p>
      ) : mode === null ? null : (
        <>
          <Segmented
            fullWidth
            aria-label="Who replies"
            value={mode}
            onChange={(next) => void handleModeSelect(next as DispatchMode)}
          >
            {ROUTING_OPTIONS.map((opt) => (
              <Segmented.Option key={opt.value} value={opt.value}>
                {opt.label}
              </Segmented.Option>
            ))}
          </Segmented>
          <p className={styles.sectionDescription}>
            {ROUTING_OPTIONS.find((opt) => opt.value === mode)?.description}
          </p>
        </>
      )}

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <span className={styles.statusText} aria-live="polite">
        {saving ? 'Saving…' : savedAt ? 'Saved' : loading || mode === null ? '' : 'Up to date'}
      </span>
    </Section>
  );
};
