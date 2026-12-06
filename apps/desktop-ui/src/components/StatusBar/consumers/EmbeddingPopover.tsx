import { useEffect, useState, type FC } from 'react';
import { Button } from '@desktop/components';
import { projectsApi, type ProjectRecord } from '@desktop/utils/api';
import { useDashboardNavigation } from '@desktop/pages/Dashboard/selection/DashboardNavigationContext';
import type { EmbeddingMaintenanceStatus } from '@desktop/utils/api/types';
import { embeddingOperationLabel } from '@desktop/utils/embeddingOperations';
import {
  embeddingWorkState,
  useCancelMaintenance,
  type EmbedWorkItem,
} from '@desktop/utils/embeddingWorkState';
import styles from './EmbeddingPopover.module.scss';

function elapsedLabel(startedAt: string | null, now = Date.now()): string {
  if (!startedAt) return '0s';
  const elapsedSeconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  if (!Number.isFinite(elapsedSeconds)) return '0s';
  if (elapsedSeconds < 60) return `${elapsedSeconds}s`;
  const minutes = Math.floor(elapsedSeconds / 60);
  return `${minutes}m ${String(elapsedSeconds % 60).padStart(2, '0')}s`;
}

const EmbeddingWorkRow: FC<{ item: EmbedWorkItem; now: number; onNavigate?: () => void }> = ({
  item,
  now,
  onNavigate,
}) => {
  const navigation = useDashboardNavigation();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [detailsFailed, setDetailsFailed] = useState(false);
  const isProject = item.nodeType === 'project';
  useEffect(() => {
    if (!isProject) return;
    let canceled = false;
    setProject(null);
    setDetailsFailed(false);
    void projectsApi
      .get(item.nodeId)
      .then((record) => {
        if (!canceled) setProject(record);
      })
      .catch((error: unknown) => {
        console.debug('[EmbeddingPopover] project details unavailable', error);
        if (!canceled) setDetailsFailed(true);
      });
    return () => {
      canceled = true;
    };
  }, [isProject, item.nodeId, item.startedAt]);

  const title = project?.name || item.nodeTitle;
  const folderPath = project
    ? project.folderPath || 'No linked folder'
    : detailsFailed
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
        {item.nodeType} · {elapsedLabel(item.startedAt, now)} elapsed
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

export const EmbeddingPopover: FC<{
  maintenance: EmbeddingMaintenanceStatus | null;
  items: EmbedWorkItem[];
  onNavigate?: () => void;
}> = ({ maintenance, items, onNavigate }) => {
  const [now, setNow] = useState(() => Date.now());
  const { canceling, stopping, cancelError, cancel } = useCancelMaintenance(maintenance);
  const active = maintenance?.running || items.length > 0;

  useEffect(() => {
    void embeddingWorkState.refreshMaintenance();
  }, []);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!active) return <div className={styles.empty}>No embeddings in progress.</div>;
  return (
    <div className={styles.surface}>
      <div className={styles.heading}>Embedding activity</div>
      {maintenance?.running && (
        <div className={styles.row}>
          <div className={styles.rowHeader}>
            <strong>{embeddingOperationLabel(maintenance.operation)}</strong>
            <Button
              variant="neutral"
              size="xs"
              loading={canceling}
              loadingText="Canceling…"
              disabled={canceling || stopping}
              onClick={() => void cancel()}
            >
              {stopping ? 'Canceling…' : 'Cancel'}
            </Button>
          </div>
          <span>
            {maintenance.processed}/{maintenance.total || '—'} processed
          </span>
          <span>{elapsedLabel(maintenance.startedAt, now)} elapsed</span>
          {maintenance.currentNodeId && (
            <span>
              Embedding {maintenance.currentNodeType ?? 'node'} {maintenance.currentNodeId}
            </span>
          )}
          {stopping && <span>Stopping after current item…</span>}
          {maintenance.failed > 0 && (
            <span className={styles.error}>
              {maintenance.failed} error{maintenance.failed === 1 ? '' : 's'}
            </span>
          )}
          {cancelError && (
            <span className={styles.alertError} role="alert">
              {cancelError}
            </span>
          )}
        </div>
      )}
      {items.map((item) => (
        <EmbeddingWorkRow
          key={`${item.nodeType}:${item.nodeId}`}
          item={item}
          now={now}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  );
};
