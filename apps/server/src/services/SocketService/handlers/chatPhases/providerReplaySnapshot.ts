import type { ProviderMessage } from '@server/services/ProviderChatService/types';

/** Save the run's private context and exchanges without reconstructing tool IDs or results. */
export function buildProviderReplaySnapshot(
  messages: ProviderMessage[],
  tail: ProviderMessage[]
): unknown[] | undefined {
  let start = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if ('ephemeral' in message && message.ephemeral) {
      start = i;
      break;
    }
  }
  if (start < 0) return undefined;
  return [...messages.slice(start), ...tail].flatMap((original) => {
    const message = structuredClone(original);
    if ('ephemeral' in message) message.ephemeral = false;
    if (Array.isArray(message.content)) {
      if (message.role === 'assistant' && !message.responses) {
        // Other protocols have no persisted provenance for opaque signatures.
        message.content = message.content.filter(
          (block) => block.type !== 'thinking' && block.type !== 'redacted_thinking'
        );
        for (const block of message.content) {
          if (block.type === 'tool_use') delete block.gemini;
        }
        if (message.content.length === 0) return [];
      }
      // JSONB key ordering must not change the argument strings sent on replay.
      return [{ ...message, content: '', serializedContent: JSON.stringify(message.content) }];
    }
    if (message.role === 'assistant' && !message.responses && !message.content) return [];
    return [message];
  });
}
