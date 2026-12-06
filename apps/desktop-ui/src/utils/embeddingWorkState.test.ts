import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmbeddingMaintenanceStatus } from './api/types';

const apiMocks = vi.hoisted(() => ({
  getMaintenanceStatus: vi.fn(),
  cancelMaintenanceJob: vi.fn(),
}));

vi.mock('./api', () => ({
  embeddingsApi: {
    getMaintenanceStatus: apiMocks.getMaintenanceStatus,
    cancelMaintenanceJob: apiMocks.cancelMaintenanceJob,
  },
}));

import { embeddingWorkState } from './embeddingWorkState';

function makeStatus(over: Partial<EmbeddingMaintenanceStatus> = {}): EmbeddingMaintenanceStatus {
  return {
    running: false,
    jobId: null,
    operation: null,
    modelId: null,
    providerId: null,
    modelKey: null,
    requestedNodeType: null,
    startedAt: null,
    finishedAt: null,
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
    ...over,
  } as EmbeddingMaintenanceStatus;
}

describe('embeddingWorkState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    embeddingWorkState.setMaintenance(null);
    embeddingWorkState.finishEmbed('doc-1111111111111-aaaaaaaaa', 'doc');
  });

  afterEach(() => {
    embeddingWorkState.setMaintenance(null);
  });

  it('skips emit and preserves snapshot identity when refreshMaintenance sees identical status', async () => {
    const listener = vi.fn();
    const unsubscribe = embeddingWorkState.subscribe(listener);

    apiMocks.getMaintenanceStatus.mockResolvedValue(makeStatus());
    await embeddingWorkState.refreshMaintenance();
    const firstSnapshot = embeddingWorkState.getSnapshot();
    expect(listener).toHaveBeenCalledTimes(1);

    // Return a fresh object with identical field values.
    apiMocks.getMaintenanceStatus.mockResolvedValue(makeStatus());
    await embeddingWorkState.refreshMaintenance();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(embeddingWorkState.getSnapshot()).toBe(firstSnapshot);

    // Changing any field emits and produces a new snapshot.
    apiMocks.getMaintenanceStatus.mockResolvedValue(
      makeStatus({ running: true, operation: 'backfill', total: 10, processed: 1 })
    );
    await embeddingWorkState.refreshMaintenance();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(embeddingWorkState.getSnapshot()).not.toBe(firstSnapshot);

    unsubscribe();
  });

  it('skips emit when finishEmbed is called for an absent item', () => {
    const listener = vi.fn();
    const unsubscribe = embeddingWorkState.subscribe(listener);

    embeddingWorkState.finishEmbed('missing-1111111111111-aaaaaaaaa', 'doc');
    expect(listener).not.toHaveBeenCalled();

    embeddingWorkState.startEmbed('doc-1111111111111-aaaaaaaaa', 'doc', 'Doc');
    expect(listener).toHaveBeenCalledTimes(1);
    embeddingWorkState.startEmbed('doc-1111111111111-aaaaaaaaa', 'doc', 'Doc');
    expect(listener).toHaveBeenCalledTimes(1);

    embeddingWorkState.finishEmbed('doc-1111111111111-aaaaaaaaa', 'doc');
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
  });
});
