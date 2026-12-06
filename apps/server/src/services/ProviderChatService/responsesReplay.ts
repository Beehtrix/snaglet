import { createHash } from 'node:crypto';
import type { ProviderMessage } from './types';

export function responseContentHash(content: ProviderMessage['content']): string {
  // JSONB reorders object keys without changing the assistant turn.
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(content)))
    .digest('hex');
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, nested]) => [key, canonicalize(nested)])
    );
  }
  return value;
}

/** Rewritten context cannot reuse opaque reasoning bound to its original turns. */
export function stripResponsesState(messages: ProviderMessage[]): void {
  for (const message of messages) {
    if (message.role === 'assistant') delete message.responses;
  }
}

export function readProviderReplay(value: unknown): ProviderMessage[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  if (
    !value.every((message: unknown) => {
      if (!message || typeof message !== 'object') return false;
      const m = message as Record<string, unknown>;
      return (
        (m.role === 'user' || m.role === 'assistant') &&
        (typeof m.content === 'string' ||
          (Array.isArray(m.content) &&
            m.content.every(
              (block: unknown) =>
                block !== null &&
                typeof block === 'object' &&
                typeof (block as Record<string, unknown>).type === 'string'
            )))
      );
    })
  )
    return undefined;
  return value as ProviderMessage[];
}
