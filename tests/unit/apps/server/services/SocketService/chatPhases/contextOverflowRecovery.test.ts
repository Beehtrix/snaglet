/**
 * contextOverflowRecovery — how the forced fold is sized after a provider rejects the prompt as
 * too long, the cut applied to oversized newest tool results, and the wording of the failure.
 */

import type { ContextBudget } from '@server/services/ContextWindowService';
import type { ProviderMessage } from '@server/services/ProviderChatService/types';
import {
  ContextOverflowError,
  OVERFLOW_BLIND_SHRINK_FRACTION,
  OVERFLOW_TARGET_WINDOW_FRACTION,
  planOverflowFold,
  shrinkLatestToolResults,
} from '@server/services/SocketService/handlers/chatPhases/contextOverflowRecovery';

// A 1M-token model as the budget resolver describes it: the trigger sits at an estimated 695k.
const budget: ContextBudget = {
  provider: 'anthropic',
  modelId: 'test-model',
  contextWindowTokens: 1_000_000,
  effectiveContextWindowTokens: 980_000,
  safetyMarginPct: 2,
  maxOutputTokens: 128_000,
  modelMaxOutputTokens: 128_000,
  systemPromptTokens: 15_000,
  toolCatalogTokens: 6_000,
  overheadTokens: 21_000,
  overheadFloored: false,
  usableBudget: 927_000,
  tokenThreshold: 695_250,
  minMessagesBeforeCompression: 6,
  maxSummaryChars: 3_500,
};

describe('planOverflowFold', () => {
  it('converts the real room into estimate units with the ratio the rejection reveals', () => {
    // The estimate said 679k (+21k overhead = 700k) while the provider counted 1,000,123.
    const plan = planOverflowFold({
      budget,
      overflow: { promptTokens: 1_000_123, limitTokens: 1_000_000 },
      estimatedPromptTokens: 679_000,
    });

    const ratio = 700_000 / 1_000_123;
    const realRoom = Math.floor((1_000_000 - 128_000) * OVERFLOW_TARGET_WINDOW_FRACTION);
    expect(plan.basis).toBe('provider_counts');
    expect(plan.estimateRatio).toBeCloseTo(ratio, 6);
    expect(plan.targetTokens).toBe(Math.floor(realRoom * ratio) - 21_000);
    // Below the rejected estimate, so the fold layers fire on the rebuild.
    expect(plan.targetTokens).toBeLessThan(679_000);
    expect(plan.budget.tokenThreshold).toBe(plan.targetTokens);
  });

  it('scales the usable room with the trigger, and lets a short thread fold', () => {
    const plan = planOverflowFold({
      budget,
      overflow: { promptTokens: 1_000_123, limitTokens: 1_000_000 },
      estimatedPromptTokens: 679_000,
    });

    expect(plan.budget.usableBudget).toBe(
      Math.floor(927_000 * (plan.targetTokens / budget.tokenThreshold))
    );
    expect(plan.budget.minMessagesBeforeCompression).toBe(2);
    // Everything else about the model is unchanged, and the caller's budget is not mutated.
    expect(plan.budget.contextWindowTokens).toBe(1_000_000);
    expect(plan.budget.overheadTokens).toBe(21_000);
    expect(budget.tokenThreshold).toBe(695_250);
  });

  it('uses the output the provider says it added, when the message states it', () => {
    const plan = planOverflowFold({
      budget: { ...budget, overheadTokens: 0 },
      overflow: { promptTokens: 195_000, requestedOutputTokens: 8_192, limitTokens: 200_000 },
      estimatedPromptTokens: 195_000,
    });

    expect(plan.estimateRatio).toBe(1);
    expect(plan.targetTokens).toBe(Math.floor((200_000 - 8_192) * OVERFLOW_TARGET_WINDOW_FRACTION));
  });

  it('does not trust an estimate that ran high: the ratio is capped at 1', () => {
    const plan = planOverflowFold({
      budget: { ...budget, overheadTokens: 0, modelMaxOutputTokens: 1_000, maxOutputTokens: 1_000 },
      overflow: { promptTokens: 10_000, limitTokens: 9_000 },
      estimatedPromptTokens: 14_000,
    });

    expect(plan.estimateRatio).toBe(1);
    expect(plan.targetTokens).toBe(Math.floor((9_000 - 1_000) * OVERFLOW_TARGET_WINDOW_FRACTION));
  });

  it('aims at a fixed share of the rejected estimate when the provider states no counts', () => {
    const plan = planOverflowFold({ budget, overflow: {}, estimatedPromptTokens: 600_000 });

    expect(plan.basis).toBe('estimate');
    expect(plan.estimateRatio).toBeNull();
    expect(plan.targetTokens).toBe(600_000 * OVERFLOW_BLIND_SHRINK_FRACTION);
  });

  it('never loosens the normal trigger', () => {
    const plan = planOverflowFold({
      budget: { ...budget, tokenThreshold: 100_000, usableBudget: 133_000 },
      overflow: {},
      estimatedPromptTokens: 900_000,
    });

    expect(plan.targetTokens).toBe(100_000);
    expect(plan.budget.usableBudget).toBe(133_000);
  });

  it('keeps a positive trigger when the overhead alone is more than what fits', () => {
    const plan = planOverflowFold({
      budget: { ...budget, overheadTokens: 900_000 },
      overflow: { promptTokens: 1_500_000, limitTokens: 1_000_000 },
      estimatedPromptTokens: 100_000,
    });

    expect(plan.targetTokens).toBe(1);
    expect(plan.budget.usableBudget).toBeGreaterThanOrEqual(1);
  });
});

describe('shrinkLatestToolResults', () => {
  const toolTurn = (content: string): ProviderMessage[] => [
    { role: 'user', content: 'Read the log.' },
    {
      role: 'assistant',
      content: [{ type: 'tool_use', id: 'call-1', name: 'action', input: {} }],
    },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call-1', content }] },
  ];
  const resultText = (messages: ProviderMessage[]): string => {
    const last = messages[messages.length - 1]!;
    const block = (last.content as Array<{ type: string; content?: unknown }>)[0]!;
    return String(block.content);
  };

  it('cuts the middle out of a newest tool result that is larger than its share', () => {
    const messages = toolTurn(`HEAD ${'x'.repeat(60_000)} TAIL`);

    // A 4,000-token trigger leaves the newest results 2,000 tokens, about 6,000 characters.
    const removed = shrinkLatestToolResults(messages, 4_000);

    const shrunk = resultText(messages);
    expect(removed).toBeGreaterThan(50_000);
    expect(shrunk.length).toBeLessThan(7_000);
    expect(shrunk.startsWith('HEAD ')).toBe(true);
    expect(shrunk.endsWith(' TAIL')).toBe(true);
    expect(shrunk).toContain('chars condensed');
  });

  it('leaves a result that fits its share alone', () => {
    const messages = toolTurn('small output');
    expect(shrinkLatestToolResults(messages, 4_000)).toBe(0);
    expect(resultText(messages)).toBe('small output');
  });

  it('touches nothing when the list does not end in tool results', () => {
    const messages: ProviderMessage[] = [{ role: 'user', content: 'y'.repeat(60_000) }];
    expect(shrinkLatestToolResults(messages, 4_000)).toBe(0);
    expect(messages[0]!.content).toHaveLength(60_000);
  });

  it('cuts text parts of a mixed result and keeps the other parts', () => {
    const image = {
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: 'AA' },
    };
    const messages = [
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'call-1',
            content: [{ type: 'text', text: 'z'.repeat(60_000) }, image],
          },
        ],
      },
    ] as unknown as ProviderMessage[];

    expect(shrinkLatestToolResults(messages, 4_000)).toBeGreaterThan(50_000);
    const parts = (
      messages[0]!.content as unknown as Array<{ content: Array<{ type: string; text?: string }> }>
    )[0]!.content;
    expect(parts[0]!.text!.length).toBeLessThan(7_000);
    expect(parts[1]).toBe(image);
  });
});

describe('ContextOverflowError', () => {
  const cause = new Error('prompt is too long: 1000123 tokens > 1000000 maximum');

  it('tells the person what happened and what to do after a fold that was not enough', () => {
    const error = new ContextOverflowError({
      overflow: { promptTokens: 1_000_123, limitTokens: 1_000_000 },
      outcome: 'refolded',
      cause,
    });

    expect(error.message).toBe(
      "This thread is too large for the model's context window, even after its history was " +
        'compacted (the provider counted 1,000,123 tokens against a limit of 1,000,000). Start ' +
        'a new thread, or switch this agent to a model with a larger context window.'
    );
    expect(error.cause).toBe(cause);
  });

  it('says the request itself is too large when nothing could fold', () => {
    const error = new ContextOverflowError({ overflow: {}, outcome: 'unfoldable', cause });

    expect(error.message).toContain('too large by itself');
    expect(error.message).toContain('Send a shorter message');
    expect(error.message).not.toContain('the provider counted');
  });

  it('fits the chat error bubble, which shows at most 400 characters', () => {
    for (const outcome of ['refolded', 'unfoldable'] as const) {
      const error = new ContextOverflowError({
        overflow: { promptTokens: 1_000_123, limitTokens: 1_000_000 },
        outcome,
        cause,
      });
      expect(error.message.length).toBeLessThanOrEqual(400);
    }
  });
});
