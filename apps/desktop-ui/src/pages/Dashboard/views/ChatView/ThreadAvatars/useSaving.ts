import { useState } from 'react';
import { getErrorMessage } from '@snaglet/shared/utils';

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
