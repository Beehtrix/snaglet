import type { FC } from 'react';
import { Button } from '@desktop/components';
import { useProject } from '@desktop/hooks/useProject';
import { useDashboardNavigation } from '@desktop/pages/Dashboard/selection/DashboardNavigationContext';
import { embeddingWorkState, type EmbedWorkItem } from '@desktop/utils/embeddingWorkState';
import { embeddingElapsedLabel } from './embeddingElapsedLabel';
import styles from './EmbeddingPopover.module.scss';

interface EmbeddingWorkRowProps {
  item: EmbedWorkItem;
  now: number;
  onNavigate?: () => void;
}

export const EmbeddingWorkRow: FC<EmbeddingWorkRowProps> = ({ item, now, onNavigate }) => {
  const navigation = useDashboardNavigation();
  const isProject = item.nodeType === 'project';
  const { project, error } = useProject(isProject ? item.nodeId : null, item.startedAt);

  const title = project?.name || item.nodeTitle;
  const folderPath = project
    ? project.folderPath || 'No linked folder'
    : error
      ? 'Folder path unavailable'
      : 'Loading folder path…';
  return (
    <div className={styles.row}>
      <div className={styles.rowHeader}>
        <strong title={title}>Embedding {title}</strong>
        {isProject && item.canCancel && (
          <Button
            variant="neutral"
            size="xs"
            loading={item.canceling}
            loadingText="Canceling…"
            disabled={item.canceling || item.cancelRequested}
            onClick={() => void embeddingWorkState.cancelProjectEmbed(item.nodeId)}
          >
            {item.cancelRequested ? 'Canceling…' : 'Cancel'}
          </Button>
        )}
      </div>
      {isProject && (
        <span className={styles.folderPath} title={project?.folderPath ?? undefined}>
          {folderPath}
        </span>
      )}
      {isProject && navigation?.openProjectSettings && (
        <Button
          variant="link"
          size="xs"
          className={styles.projectLink}
          onClick={() => {
            navigation.openProjectSettings?.(item.nodeId);
            onNavigate?.();
          }}
        >
          Open project settings
        </Button>
      )}
      <span>
        {item.nodeType} · {embeddingElapsedLabel(item.startedAt, now)} elapsed
      </span>
      {item.cancelRequested && <span>Stopping embedding work…</span>}
      {item.cancelError && (
        <span className={styles.alertError} role="alert">
          {item.cancelError}
        </span>
      )}
    </div>
  );
};
