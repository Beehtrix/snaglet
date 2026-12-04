/**
 * Recovery for a provider rejecting a request because the prompt exceeds the model's context
 * window. Compaction triggers on an estimate, so a low estimate lets the real prompt overflow.
 * The turn loop then forces one fold and retries once. Nothing is folded here: this returns a
 * tighter budget and the prompt builder's existing compaction layers do the work.
 */

import { getErrorMessage } from '@snaglet/shared/utils';
import { logger } from '@server/config/logger';
import { LogsService } from '@server/services/LogsService';
import { estimateSessionTokens } from '@server/services/TokenEstimator';
import type { ContextBudget } from '@server/services/contextWindow/budget';
import { requestMaxOutputTokens } from '@server/services/contextWindow/budget';
import { INGEST_CHARS_PER_TOKEN } from '@server/services/contextWindow/adaptiveLimits';
import type { ContextOverflowInfo } from '@server/services/ProviderChatService/errors';
import type { ProviderMessage } from '@server/services/ProviderChatService/types';
import { condenseVerbatimText } from '@server/services/ToolService/toolResultFormat';

/** Share of the window, after the reply's reserve, that the retried prompt may use. */
export const OVERFLOW_TARGET_WINDOW_FRACTION = 0.85;
/** Share of the rejected estimate to aim for when the provider gave no token counts. */
export const OVERFLOW_BLIND_SHRINK_FRACTION = 0.5;
/** Largest share of the new trigger the latest tool results may keep. */
export const OVERFLOW_LATEST_RESULT_SHARE = 0.5;

export interface OverflowFoldPlan {
  /** The run's budget, tightened to what fits. */
  budget: ContextBudget;
  /** The new compaction trigger, in estimated tokens. */
  targetTokens: number;
  basis: 'provider_counts' | 'estimate';
  /** Estimated tokens per real token for the rejected request; null without provider counts. */
  estimateRatio: number | null;
}

const finiteOr = (value: number | null | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/** Tighten `budget` so the next prompt build compacts enough to fit. */
export function planOverflowFold(args: {
  budget: ContextBudget;
  overflow: ContextOverflowInfo;
  estimatedPromptTokens: number;
}): OverflowFoldPlan {
  const { budget, overflow } = args;
  const estimatedPromptTokens = Math.max(1, Math.floor(args.estimatedPromptTokens));
  const overheadTokens = Math.max(0, finiteOr(budget.overheadTokens, 0));
  const currentThreshold = finiteOr(budget.tokenThreshold, estimatedPromptTokens);

  let target: number;
  let basis: OverflowFoldPlan['basis'];
  let estimateRatio: number | null = null;
  const { promptTokens, limitTokens } = overflow;
  if (promptTokens && limitTokens) {
    // The reply shares the window with the prompt. Reserve at most half for it.
    const outputReserve = Math.min(
      Math.floor(limitTokens / 2),
      Math.max(
        0,
        overflow.requestedOutputTokens ??
          requestMaxOutputTokens(budget) ??
          finiteOr(budget.maxOutputTokens, 0)
      )
    );
    const realRoom = Math.floor((limitTokens - outputReserve) * OVERFLOW_TARGET_WINDOW_FRACTION);
    // Convert real tokens to estimate units. Capped at 1: an estimate that ran high needs no
    // correction.
    estimateRatio = Math.min(1, (estimatedPromptTokens + overheadTokens) / promptTokens);
    target = Math.floor(realRoom * estimateRatio) - overheadTokens;
    basis = 'provider_counts';
  } else {
    target = Math.floor(estimatedPromptTokens * OVERFLOW_BLIND_SHRINK_FRACTION);
    basis = 'estimate';
  }

  // Stay at or below the normal trigger and below the rejected prompt, so the rebuild compacts.
  const targetTokens = Math.max(1, Math.min(target, currentThreshold, estimatedPromptTokens - 1));
  const scale = currentThreshold > 0 ? Math.min(1, targetTokens / currentThreshold) : 1;
  const usableBudget = Math.max(
    targetTokens,
    Math.floor(finiteOr(budget.usableBudget, targetTokens) * scale)
  );

  return {
    budget: {
      ...budget,
      tokenThreshold: targetTokens,
      usableBudget,
      // Let a thread of a few very large messages compact too.
      minMessagesBeforeCompression: 2,
    },
    targetTokens,
    basis,
    estimateRatio,
  };
}

/**
 * Trim the latest tool results in place when they exceed their share of the new trigger, since
 * compacting history cannot shrink them. Returns the number of characters removed.
 */
export function shrinkLatestToolResults(messages: ProviderMessage[], targetTokens: number): number {
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user' || !Array.isArray(last.content)) return 0;
  const results = last.content.filter((block) => block.type === 'tool_result');
  if (results.length === 0) return 0;

  const capChars = Math.max(
    1_000,
    Math.floor(
      (targetTokens * OVERFLOW_LATEST_RESULT_SHARE * INGEST_CHARS_PER_TOKEN) / results.length
    )
  );
  let removed = 0;
  const cut = (text: string): string => {
    const shorter = condenseVerbatimText(text, { budget: capChars });
    removed += text.length - shorter.length;
    return shorter;
  };
  for (const block of results) {
    if (block.type !== 'tool_result') continue;
    if (typeof block.content === 'string') {
      block.content = cut(block.content);
      continue;
    }
    for (const part of block.content) {
      if (part.type === 'text') part.text = cut(part.text);
    }
  }
  return removed;
}

function describeCounts(overflow: ContextOverflowInfo): string {
  const { promptTokens, limitTokens } = overflow;
  if (!promptTokens || !limitTokens) return '';
  const format = (value: number): string => value.toLocaleString('en-US');
  return ` (the provider counted ${format(promptTokens)} tokens against a limit of ${format(limitTokens)})`;
}

/**
 * Thrown when recovery cannot make the prompt fit. The message is shown in the thread; the
 * provider's error is kept as `cause`.
 */
export class ContextOverflowError extends Error {
  override readonly name = 'ContextOverflowError';
  readonly overflow: ContextOverflowInfo;
  /** `refolded`: the retry was rejected too. `unfoldable`: nothing could be compacted. */
  readonly outcome: 'refolded' | 'unfoldable';

  constructor(args: {
    overflow: ContextOverflowInfo;
    outcome: 'refolded' | 'unfoldable';
    cause: unknown;
  }) {
    const counts = describeCounts(args.overflow);
    super(
      args.outcome === 'refolded'
        ? `This thread is too large for the model's context window, even after its history was ` +
            `compacted${counts}. Start a new thread, or switch this agent to a model with a ` +
            `larger context window.`
        : `This request is too large for the model's context window${counts}, and compacting ` +
            `the thread's history cannot make it fit: the latest message or tool result is too ` +
            `large by itself. Send a shorter message, start a new thread, or switch this agent ` +
            `to a model with a larger context window.`,
      { cause: args.cause }
    );
    this.overflow = args.overflow;
    this.outcome = args.outcome;
  }
}

function describeRecovery(d: {
  overflow: ContextOverflowInfo;
  budget: ContextBudget;
  agentName: string;
  runId: string | null;
  plan: OverflowFoldPlan;
  estimatedBefore: number;
  estimatedAfter: number;
  resultCharsCut: number;
}): string {
  const { overflow, budget, plan } = d;
  const counts =
    overflow.promptTokens && overflow.limitTokens
      ? ` (${overflow.promptTokens} real tokens > ${overflow.limitTokens})`
      : '';
  const basis = plan.basis === 'provider_counts' ? 'the provider counts' : 'the estimate';
  const cut =
    d.resultCharsCut > 0 ? `, ${d.resultCharsCut} chars cut from the latest tool results` : '';
  return (
    `[context] overflow recovery: agent=${d.agentName} run=${d.runId} ` +
    `${budget.provider}/${budget.modelId} rejected the prompt as too long${counts}; ` +
    `est. tokens ${d.estimatedBefore} → ${d.estimatedAfter} ` +
    `(forced trigger ${plan.targetTokens}, sized from ${basis}${cut})`
  );
}

/**
 * Rebuild the prompt against a tighter budget and return the messages to send again.
 * Throws ContextOverflowError when the turn already used its one recovery, or when the rebuild
 * did not shrink the prompt.
 */
export async function recoverFromContextOverflow(args: {
  overflow: ContextOverflowInfo;
  /** The provider's rejection. */
  cause: unknown;
  /** Whether this turn already used its one recovery. */
  alreadyUsed: boolean;
  budget: ContextBudget;
  systemPrompt: string | undefined;
  rejectedMessages: ProviderMessage[];
  /** The run's message list. Its latest tool results may be trimmed in place. */
  agentMessages: ProviderMessage[];
  /** Builds the prompt against the tightened budget. */
  rebuild: (budget: ContextBudget) => Promise<ProviderMessage[]>;
  abortSignal: AbortSignal;
  log: Record<string, unknown> & { agentName: string; runId: string | null };
}): Promise<ProviderMessage[]> {
  const { overflow, budget, log } = args;
  const fields = {
    ...log,
    providerPromptTokens: overflow.promptTokens ?? null,
    providerLimitTokens: overflow.limitTokens ?? null,
    error: getErrorMessage(args.cause),
  };
  if (args.alreadyUsed) {
    LogsService.warn('context overflow after the forced fold: failing the turn', fields);
    throw new ContextOverflowError({ overflow, outcome: 'refolded', cause: args.cause });
  }

  const estimate = (messages: ProviderMessage[]): number =>
    estimateSessionTokens(messages, args.systemPrompt, budget.provider, budget.modelId);
  const estimatedBefore = estimate(args.rejectedMessages);
  const plan = planOverflowFold({ budget, overflow, estimatedPromptTokens: estimatedBefore });
  LogsService.warn('context overflow: forcing a history fold and retrying once', {
    ...fields,
    estimatedTokens: estimatedBefore,
    normalTrigger: budget.tokenThreshold ?? null,
    forcedTrigger: plan.targetTokens,
    sizedFrom: plan.basis,
  });

  const resultCharsCut = shrinkLatestToolResults(args.agentMessages, plan.targetTokens);
  const messages = await args.rebuild(plan.budget);
  const estimatedAfter = estimate(messages);
  logger.info(
    describeRecovery({
      overflow,
      budget,
      agentName: log.agentName,
      runId: log.runId,
      plan,
      estimatedBefore,
      estimatedAfter,
      resultCharsCut,
    })
  );
  if (args.abortSignal.aborted) {
    throw new DOMException('run aborted during overflow recovery', 'AbortError');
  }
  if (estimatedAfter >= estimatedBefore) {
    throw new ContextOverflowError({ overflow, outcome: 'unfoldable', cause: args.cause });
  }
  return messages;
}
