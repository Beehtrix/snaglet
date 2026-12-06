import { useEffect, useState, type FC } from 'react';
import { getErrorMessage, modelOptionLabels } from '@snaglet/shared/utils';
import { KEYLESS_PROVIDER_IDS } from '@desktop/components/AgentModelEditor';
import { refreshModelData, useModelData } from '@desktop/components/ModelSelector/ModelSelector';
import { Select } from '@desktop/components/controls';
import styles from './AgentSettingsPage.module.scss';

export interface ModelRef {
  providerId: string;
  modelId: string;
  credentialId: string | null;
}

/** Runs one save at a time and keeps its error for the caller to show. */
export function useSaving<T>(save: (next: T) => Promise<void>) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (next: T) => {
    setSaving(true);
    setError(null);
    try {
      await save(next);
    } catch (err) {
      setError(getErrorMessage(err, 'Save failed'));
    } finally {
      setSaving(false);
    }
  };
  return { saving, error, run };
}

interface ModelChoiceProps {
  /** Names the group of dropdowns. */
  label: string;
  /** The model in effect: the thread's own choice, else the default. */
  value: { providerId: string | null; modelId: string | null; credentialId: string | null };
  quiet?: boolean;
  disabled: boolean;
  /** Called once a provider, model and credential are all chosen. */
  onPick: (next: ModelRef) => void;
}

/**
 * A provider dropdown, a model dropdown for that provider, and a credential
 * dropdown where the provider has more than one. Picking a model saves; a
 * new provider waits for its model.
 */
export const ModelChoice: FC<ModelChoiceProps> = ({ label, value, quiet, disabled, onPick }) => {
  const { providers, models, credentials, loading } = useModelData();

  // The preferred credential if it is this provider's, else the provider's
  // primary one, which is what a run uses when none is pinned.
  const credentialFor = (providerId: string | null, preferredId: string | null) => {
    const own = credentials.filter((c) => c.providerId === providerId);
    const primaryId = providers.find((p) => p.id === providerId)?.primaryCredentialId;
    return (
      (own.find((c) => c.id === preferredId) ?? own.find((c) => c.id === primaryId))?.id ?? null
    );
  };

  const valueCredentialId = credentialFor(value.providerId, value.credentialId);
  const [providerId, setProviderId] = useState(value.providerId);
  const [modelId, setModelId] = useState(value.modelId);
  const [credentialId, setCredentialId] = useState(valueCredentialId);
  useEffect(() => {
    setProviderId(value.providerId);
    setModelId(value.modelId);
    setCredentialId(valueCredentialId);
  }, [value.providerId, value.modelId, valueCredentialId]);

  const providerModels = models.filter((m) => m.providerId === providerId);
  const modelLabels = modelOptionLabels(providerModels);
  const providerCredentials = credentials.filter((c) => c.providerId === providerId);
  const primaryCredentialId = credentialFor(providerId, null);
  const missingCredential =
    !loading && providerId !== null && !KEYLESS_PROVIDER_IDS.has(providerId) && !credentialId;
  const locked = disabled || loading;
  const size = quiet ? 'sm' : 'md';

  return (
    <div
      role="group"
      aria-label={label}
      className={styles.modelChoice}
      data-quiet={quiet || undefined}
    >
      <label className={styles.field}>
        <span>Provider</span>
        <Select
          size={size}
          value={providerId ?? ''}
          disabled={locked}
          onChange={(e) => {
            const next = e.target.value;
            setProviderId(next);
            setModelId(null);
            setCredentialId(credentialFor(next, null));
            // Its models may have been imported since the last read.
            refreshModelData();
          }}
        >
          {providerId === null && (
            <option value="" disabled>
              Select provider…
            </option>
          )}
          {providerId !== null && !providers.some((p) => p.id === providerId) && (
            <option value={providerId}>{providerId}</option>
          )}
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name || p.id}
            </option>
          ))}
        </Select>
      </label>
      <label className={styles.field}>
        <span>Model</span>
        <Select
          size={size}
          value={modelId ?? ''}
          disabled={locked || providerId === null || missingCredential}
          onChange={(e) => {
            const next = e.target.value;
            setModelId(next);
            if (providerId) onPick({ providerId, modelId: next, credentialId });
          }}
        >
          {modelId === null && (
            <option value="" disabled>
              Select model…
            </option>
          )}
          {modelId !== null && !providerModels.some((m) => m.modelId === modelId) && (
            <option value={modelId}>{modelId}</option>
          )}
          {providerModels.map((m, index) => {
            const optionLabel = modelLabels[index] ?? m.modelId;
            return (
              <option key={m.id} value={m.modelId}>
                {m.metadata?.entitlement?.status === 'plan_blocked'
                  ? `${optionLabel} — not on your plan`
                  : optionLabel}
              </option>
            );
          })}
        </Select>
      </label>
      {providerCredentials.length > 1 && (
        <label className={styles.field}>
          <span>Credential</span>
          <Select
            size={size}
            value={credentialId ?? ''}
            disabled={locked}
            onChange={(e) => {
              const next = e.target.value;
              setCredentialId(next);
              if (providerId && modelId) onPick({ providerId, modelId, credentialId: next });
            }}
          >
            {providerCredentials.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id === primaryCredentialId ? `${c.label || c.id} (primary)` : c.label || c.id}
              </option>
            ))}
          </Select>
        </label>
      )}
      {missingCredential && (
        <p className={styles.note}>Save a credential for this provider before choosing a model.</p>
      )}
    </div>
  );
};
