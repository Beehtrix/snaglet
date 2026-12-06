import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { embeddingWorkState } from '@desktop/utils/embeddingWorkState';
import { emitLibraryEvent } from '@desktop/utils/workspaceEvents';
import { StatusBar } from '../StatusBar';
import { StatusBarProvider, useStatusBarStore } from '../StatusBarContext';
import { EmbeddingSlot } from './EmbeddingSlot';

const apiMocks = vi.hoisted(() => ({
  getMaintenanceStatus: vi.fn(),
  cancelMaintenanceJob: vi.fn(),
}));

vi.mock('@desktop/utils/api', () => ({
  embeddingsApi: {
    getMaintenanceStatus: apiMocks.getMaintenanceStatus,
    cancelMaintenanceJob: apiMocks.cancelMaintenanceJob,
  },
}));

const idleStatus = {
  running: false,
  jobId: null,
  operation: null,
  modelId: null,
  providerId: null,
  modelKey: null,
  requestedNodeType: null,
  startedAt: null,
  finishedAt: null,
  cancelledAt: null,
  cancelRequested: false,
  total: 0,
  processed: 0,
  succeeded: 0,
  failed: 0,
  skipped: 0,
  deleted: 0,
  estimatedTokensTotal: 0,
  estimatedTokensProcessed: 0,
  currentNodeType: null,
  currentNodeId: null,
  lastError: null,
};

const renderSlot = () =>
  render(
    <StatusBarProvider>
      <EmbeddingSlot />
      <StatusBar />
    </StatusBarProvider>
  );

describe('EmbeddingSlot', () => {
  beforeEach(async () => {
    apiMocks.getMaintenanceStatus.mockResolvedValue(idleStatus);
    embeddingWorkState.finishEmbed('doc-1', 'doc');
    embeddingWorkState.finishEmbed('doc-1', 'task');
    await embeddingWorkState.refreshMaintenance();
    vi.clearAllMocks();
  });

  afterEach(() => vi.clearAllMocks());

  it('shows a muted idle chip and lists a manual embed while it is active', async () => {
    renderSlot();
    expect(await screen.findByRole('button', { name: '0 embeddings' })).toHaveAttribute(
      'title',
      'No embeddings in progress'
    );

    act(() => embeddingWorkState.startEmbed('doc-1', 'doc', 'Quarterly plan'));
    const active = await screen.findByRole('button', { name: 'Embedding' });
    fireEvent.click(active);
    expect(screen.getByText('Embedding Quarterly plan')).toBeInTheDocument();
    expect(screen.getByText(/doc · \d+s elapsed/)).toBeInTheDocument();
  });

  it('tracks same-ID nodes of different types independently', async () => {
    renderSlot();

    act(() => {
      embeddingWorkState.startEmbed('doc-1', 'doc', 'Document title');
      embeddingWorkState.startEmbed('doc-1', 'task', 'Task title');
      embeddingWorkState.finishEmbed('doc-1', 'doc');
    });

    const active = await screen.findByRole('button', { name: 'Embedding' });
    fireEvent.click(active);
    expect(screen.queryByText('Embedding Document title')).not.toBeInTheDocument();
    expect(screen.getByText('Embedding Task title')).toBeInTheDocument();
    expect(screen.getByText(/task · \d+s elapsed/)).toBeInTheDocument();
  });

  it('shows maintenance progress and errors', async () => {
    apiMocks.getMaintenanceStatus.mockResolvedValue({
      ...idleStatus,
      running: true,
      operation: 'backfill',
      startedAt: new Date().toISOString(),
      total: 500,
      processed: 142,
      succeeded: 139,
      failed: 3,
      currentNodeType: 'doc',
      currentNodeId: 'doc-current',
    });

    renderSlot();
    const active = await screen.findByRole('button', { name: 'Embedding' });
    fireEvent.click(active);
    await waitFor(() => expect(screen.getByText('Backfill')).toBeInTheDocument());
    expect(screen.getByText('142/500 processed')).toBeInTheDocument();
    expect(screen.getByText('3 errors')).toBeInTheDocument();
    expect(screen.getByText('Embedding doc doc-current')).toBeInTheDocument();
  });

  it('counts a single failure as one error, not "1 errors"', async () => {
    apiMocks.getMaintenanceStatus.mockResolvedValue({
      ...idleStatus,
      running: true,
      operation: 'backfill',
      startedAt: new Date().toISOString(),
      total: 10,
      processed: 4,
      succeeded: 3,
      failed: 1,
    });

    renderSlot();
    fireEvent.click(await screen.findByRole('button', { name: 'Embedding' }));
    await waitFor(() => expect(screen.getByText('Backfill')).toBeInTheDocument());
    expect(screen.getByText('1 error')).toBeInTheDocument();
  });

  it('stops polling and avoids StatusBar churn while idle', async () => {
    vi.useFakeTimers();
    try {
      const storeListener = vi.fn();
      const Observer = () => {
        const store = useStatusBarStore();
        store.subscribe(storeListener);
        return null;
      };
      render(
        <StatusBarProvider>
          <Observer />
          <EmbeddingSlot />
          <StatusBar />
        </StatusBarProvider>
      );
      await act(async () => {});
      expect(apiMocks.getMaintenanceStatus).toHaveBeenCalledTimes(1);
      const callsAfterMount = storeListener.mock.calls.length;

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(apiMocks.getMaintenanceStatus).toHaveBeenCalledTimes(1);
      expect(storeListener).toHaveBeenCalledTimes(callsAfterMount);

      // Event-driven refresh triggers on file embedding coverage changes without churning StatusBar.
      act(() => emitLibraryEvent({ type: 'file-embedding-coverage-changed' }));
      await act(async () => {});
      expect(apiMocks.getMaintenanceStatus).toHaveBeenCalledTimes(2);
      expect(storeListener).toHaveBeenCalledTimes(callsAfterMount);
    } finally {
      vi.useRealTimers();
    }
  });

  it('polls every 2s while maintenance is running and stops once it finishes', async () => {
    vi.useFakeTimers();
    try {
      const running = {
        ...idleStatus,
        running: true,
        operation: 'backfill' as const,
        startedAt: new Date().toISOString(),
        total: 10,
        processed: 2,
      };
      apiMocks.getMaintenanceStatus.mockResolvedValue(running);

      renderSlot();
      await act(async () => {});
      expect(apiMocks.getMaintenanceStatus).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000);
      });
      expect(apiMocks.getMaintenanceStatus).toHaveBeenCalledTimes(2);

      apiMocks.getMaintenanceStatus.mockResolvedValue(idleStatus);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000);
      });
      expect(apiMocks.getMaintenanceStatus).toHaveBeenCalledTimes(3);

      // Now idle again — no more 2s polling.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(apiMocks.getMaintenanceStatus).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('allows canceling a running maintenance job from the popover', async () => {
    const running = {
      ...idleStatus,
      running: true,
      jobId: 'job-1111111111111-aaaaaaaaa',
      operation: 'backfill' as const,
      startedAt: new Date().toISOString(),
      total: 10,
      processed: 2,
    };
    apiMocks.getMaintenanceStatus.mockResolvedValue(running);
    apiMocks.cancelMaintenanceJob.mockResolvedValue({ ...running, cancelRequested: true });

    renderSlot();
    fireEvent.click(await screen.findByRole('button', { name: 'Embedding' }));
    const cancelBtn = await screen.findByRole('button', { name: 'Cancel' });
    fireEvent.click(cancelBtn);

    await waitFor(() => expect(apiMocks.cancelMaintenanceJob).toHaveBeenCalledOnce());
    expect(await screen.findByText('Stopping after current item…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Canceling…' })).toBeDisabled();
  });
});
