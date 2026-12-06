import type { FC } from 'react';
import styles from './AgentSettingsPage.module.scss';

/** Says whether a setting is the agent's own or was changed for this thread. */
export const OverrideTag: FC<{ overridden: boolean }> = ({ overridden }) => (
  <span
    className={styles.tag}
    data-overridden={overridden || undefined}
    title={overridden ? 'Overridden for this thread' : "The agent's default"}
  >
    {overridden ? 'overridden' : 'default'}
  </span>
);
