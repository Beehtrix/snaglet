import { withAbortSignal } from '@server/utils/withAbortSignal';
import type { EmbedNodeResult } from './EmbeddingOrchestrator';

interface FileEmbedFlight {
  controller: AbortController;
  consumers: number;
  work: Promise<EmbedNodeResult>;
}

/** Canceling one caller preserves shared work until every consumer has left. */
export class FileEmbeddingFlights {
  private readonly flights = new Map<string, FileEmbedFlight>();

  get size(): number {
    return this.flights.size;
  }

  /** Successful waiters reuse the result and report `skipped: 'unchanged'`. */
  async run(
    key: string,
    generate: (signal: AbortSignal) => Promise<EmbedNodeResult>,
    signal?: AbortSignal
  ): Promise<EmbedNodeResult> {
    for (;;) {
      signal?.throwIfAborted();
      const existing = this.flights.get(key);
      if (existing?.controller.signal.aborted) {
        // Avoid overlapping the native call abandoned by the previous job.
        await withAbortSignal(Promise.allSettled([existing.work]), signal);
        continue;
      }
      const flight = existing ?? this.start(key, generate);
      flight.consumers += 1;
      try {
        const result = await withAbortSignal(flight.work, signal);
        if (!existing || !result.ok) return result;
        return { ...result, skipped: 'unchanged' };
      } finally {
        flight.consumers -= 1;
        if (flight.consumers === 0) flight.controller.abort();
      }
    }
  }

  private start(
    key: string,
    generate: (signal: AbortSignal) => Promise<EmbedNodeResult>
  ): FileEmbedFlight {
    const controller = new AbortController();
    const flight: FileEmbedFlight = {
      controller,
      consumers: 0,
      work: Promise.resolve().then(() => generate(controller.signal)),
    };
    this.flights.set(key, flight);
    void Promise.allSettled([flight.work]).then(() => {
      if (this.flights.get(key) === flight) this.flights.delete(key);
    });
    return flight;
  }
}
