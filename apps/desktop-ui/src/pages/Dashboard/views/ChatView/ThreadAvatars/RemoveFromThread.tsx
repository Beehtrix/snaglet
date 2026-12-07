import { useState, type FC } from 'react';
import { getErrorMessage } from '@snaglet/shared/utils';
import { Button } from '@desktop/components';
import { threadsApi } from '@desktop/utils/api';
import styles from './ThreadAvatars.module.scss';

interface RemoveFromThreadProps {
  threadId: string;
  agentId: string;
  agentName: string;
  onRemoved: (agentId: string) => void;
}

/**
 * The foot of an agent's popover: takes the agent out of the thread after a
 * second click. It can be added again, so the question is asked in place.
 */
export const RemoveFromThread: FC<RemoveFromThreadProps> = ({
  threadId,
  agentId,
  agentName,
  onRemoved,
}) => {
  // `declined` is `idle` with focus put back on the button the question replaced.
  const [step, setStep] = useState<'idle' | 'asking' | 'declined'>('idle');
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await threadsApi.removeParticipant(threadId, agentId);
      onRemoved(agentId);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to remove agent from thread'));
      setRemoving(false);
      setStep('declined');
    }
  };

  return (
    <footer className={styles.popoverFooter}>
      {error && (
        <p className={styles.footerError} role="alert">
          {error}
        </p>
      )}
      {step === 'asking' ? (
        <>
          <span className={styles.footerQuestion}>Remove {agentName} from this thread?</span>
          <Button
            variant="neutral"
            size="sm"
            autoFocus
            disabled={removing}
            onClick={() => setStep('declined')}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={removing}
            loadingText="Removing…"
            onClick={() => void remove()}
          >
            Confirm remove
          </Button>
        </>
      ) : (
        <Button
          variant="danger"
          size="sm"
          autoFocus={step === 'declined'}
          onClick={() => setStep('asking')}
        >
          Remove from thread
        </Button>
      )}
    </footer>
  );
};
