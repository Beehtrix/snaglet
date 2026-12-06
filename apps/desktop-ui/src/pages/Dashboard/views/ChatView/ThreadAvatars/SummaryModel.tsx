import { useEffect, useId, useState, type FC } from 'react';
import { Button } from '@desktop/components';
import { AgentModelEditor } from '@desktop/components/AgentModelEditor';
import {
  settingsApi,
  asAgentUtilityModels,
  asThreadAgentUtilityModels,
  type UtilityModelRef,
} from '@desktop/utils/api';
import { getErrorMessage } from '@snaglet/shared/utils';
import { useSaving } from './useSaving';
import styles from './AgentSettingsPage.module.scss';

const SETTING_KEY = 'thread_summary_model_overrides';

interface SummarySettings {
  /** This thread's choice for this agent. */
  override: UtilityModelRef | null;
  /** The agent's own summary model, used in every thread without a choice. */
  agentDefault: UtilityModelRef | null;
}

interface SummaryModelProps {
  threadId: string;
  agentId: string;
  /** The agent's model in this thread, which summaries use when nothing else is set. */
  chatModel: { providerId: string | null; modelId: string | null };
}

/**
 * Which model writes this agent's summaries in this thread. The choice is one
 * entry of the `agent.thread_summary_model_overrides` setting, written on its own.
 */
export const SummaryModel: FC<SummaryModelProps> = ({ threadId, agentId, chatModel }) => {
  const [settings, setSettings] = useState<SummarySettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const choiceId = useId();

  useEffect(() => {
    let canceled = false;
    setSettings(null);
    setLoadError(null);
    settingsApi.registry().then(
      (records) => {
        if (canceled) return;
        const current = (key: string) =>
          records.find((r) => r.category === 'agent' && r.key === key)?.current;
        setSettings({
          override: asThreadAgentUtilityModels(current(SETTING_KEY))[threadId]?.[agentId] ?? null,
          agentDefault: asAgentUtilityModels(current('summary_model_overrides'))[agentId] ?? null,
        });
      },
      (err: unknown) => {
        if (!canceled) setLoadError(getErrorMessage(err, 'Failed to load the summary model'));
      }
    );
    return () => {
      canceled = true;
    };
  }, [threadId, agentId]);

  const { saving, error, run } = useSaving(async (next: UtilityModelRef | null) => {
    const path = [threadId, agentId];
    const saved = next
      ? await settingsApi.putEntry('agent', SETTING_KEY, path, next)
      : await settingsApi.deleteEntry('agent', SETTING_KEY, path);
    const override = asThreadAgentUtilityModels(saved)[threadId]?.[agentId] ?? null;
    setSettings((prev) => (prev ? { ...prev, override } : prev));
    if (!next) setChanging(false);
  });

  if (loadError) {
    return (
      <p className={`${styles.block} ${styles.error}`} role="alert">
        {loadError}
      </p>
    );
  }
  if (!settings) return null;

  const { override, agentDefault } = settings;
  const inEffect: SummaryModelProps['chatModel'] & { credentialId?: string | null } =
    override ?? agentDefault ?? chatModel;
  let line = 'Summaries use the same model (default)';
  if (override) line = `Summaries use ${override.modelId} (changed for this thread)`;
  else if (agentDefault) line = `Summaries use ${agentDefault.modelId} (agent default)`;

  return (
    <div className={`${styles.block} ${styles.summary}`}>
      <div className={styles.summaryLine}>
        <span className={styles.summaryText}>{line}</span>
        {override ? (
          <Button variant="link" size="xs" disabled={saving} onClick={() => void run(null)}>
            Back to default
          </Button>
        ) : (
          <Button
            variant="link"
            size="xs"
            aria-expanded={changing}
            aria-controls={choiceId}
            onClick={() => setChanging((value) => !value)}
          >
            Change
          </Button>
        )}
      </div>
      {(override !== null || changing) && (
        <div id={choiceId}>
          <AgentModelEditor
            compact={{ label: 'Summary model', quiet: true }}
            value={{
              providerId: inEffect.providerId,
              modelId: inEffect.modelId,
              credentialId: inEffect.credentialId ?? null,
            }}
            disabled={saving}
            onSave={async ({ providerId, modelId, credentialId }) => {
              if (providerId && modelId) await run({ providerId, modelId, credentialId });
            }}
          />
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
