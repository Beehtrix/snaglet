/**
 * contextOverflowRecovery — what the turn loop needs when a provider refuses a request because
 * the prompt does not fit the model's context window.
 *
 * Compaction triggers on an ESTIMATE of the prompt (TokenEstimator). When the estimate runs low,
 * the real prompt reaches the model's limit before the estimate reaches the trigger, nothing
 * folds, and the provider rejects every request. The turn loop then forces the fold once and
 * retries once. This module does not fold anything itself: it returns a tighter copy of the run's
 * budget, and the prompt builder's existing layers (history fold, in-run compaction) do the work
 * against it.
 *
 * Sizing. When the provider states its own counts, the ratio between the estimate and the real
 * count of the rejected request converts the real room into estimate units, so the fold lands
 * under the real limit. Without counts the fold aims at a fixed share of the rejected estimate.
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

/** Share of the real room (limit minus the reply's reserve) the retried prompt may use. */
export const OVERFLOW_TARGET_WINDOW_FRACTION = 0.85;
/** With no counts from the provider, the retried prompt aims at this share of the rejected one. */
export const OVERFLOW_BLIND_SHRINK_FRACTION = 0.5;
/** The newest tool results may keep at most this share of the corrected trigger. */
export const OVERFLOW_LATEST_RESULT_SHARE = 0.5;

export interface OverflowFoldPlan {
  /** The run's budget with the trigger and the usable room pulled down to what really fits. */
  budget: ContextBudget;
  /** The trigger the fold runs against, in estimated tokens. */
  targetTokens: number;
  /** Where the target came from: the provider's own counts, or the rejected estimate alone. */
  basis: 'provider_counts' | 'estimate';
  /** Estimated tokens per real token on the rejected request; null without provider counts. */
  estimateRatio: number | null;
}

const finiteOr = (value: number | null | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/**
 * Tighten `budget` so the next prompt build folds enough to fit. `estimatedPromptTokens` is the
 * rejected payload as compression measures it (the persona plus the messages).
 */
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
    // The reply needs room inside the same window; never reserve more than half of it.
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
    // Estimate units per real token. Above 1 the estimate was not low; trust the real room as is.
    estimateRatio = Math.min(1, (estimatedPromptTokens + overheadTokens) / promptTokens);
    target = Math.floor(realRoom * estimateRatio) - overheadTokens;
    basis = 'provider_counts';
  } else {
    target = Math.floor(estimatedPromptTokens * OVERFLOW_BLIND_SHRINK_FRACTION);
    basis = 'estimate';
  }

  // Never looser than the normal trigger, and always below the payload that was just rejected,
  // so the fold layers fire on the rebuild.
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
      // A thread of a few very large messages still has to fold: one old message is enough.
      minMessagesBeforeCompression: 2,
    },
    targetTokens,
    basis,
    estimateRatio,
  };
}

/**
 * Head-and-tail the newest tool results when they alone hold more than their share of the
 * corrected trigger. Folding history cannot shrink the results the model is about to read, so
 * this is the one thing the recovery cuts inside the current run. In place; returns the
 * characters removed (0 when the list does not end in tool results, or they already fit).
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
 * The turn's failure when the forced fold could not make the prompt fit. Its message is what the
 * person reads in the thread, so it says what happened and what they can do; the provider's own
 * error stays on `cause` for the logs.
 */
export class ContextOverflowError extends Error {
  override readonly name = 'ContextOverflowError';
  readonly overflow: ContextOverflowInfo;
  /** `refolded`: the retry after the fold was rejected too. `unfoldable`: nothing could fold. */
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

/**
 * The one forced fold of a turn. Tightens the budget, rebuilds the prompt through `rebuild` (the
 * turn's own prompt builder, so the history fold and in-run compaction it already runs do the
 * work), and returns the payload to re-send.
 *
 * Throws ContextOverflowError when this turn already used its recovery, or when the rebuild
 * folded nothing (the same request would be rejected the same way). A stop pressed during the
 * fold surfaces as the AbortError the compactors throw.
 */
export async function recoverFromContextOverflow(args: {
  overflow: ContextOverflowInfo;
  /** The provider's rejection, kept as the cause of a ContextOverflowError. */
  cause: unknown;
  /** True when this turn already forced a fold: the rejection then fails the turn. */
  alreadyUsed: boolean;
  budget: ContextBudget;
  /** The persona text compression counts beside the messages. */
  systemPrompt: string | undefined;
  /** The payload the provider just rejected. */
  rejectedMessages: ProviderMessage[];
  /** The run's own message list, which the fold rewrites in place. */
  agentMessages: ProviderMessage[];
  /** Rebuild the prompt against the tightened budget; the caller keeps that budget. */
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
    `[context] overflow recovery: agent=${log.agentName} run=${log.runId} ` +
      `${budget.provider}/${budget.modelId} rejected the prompt as too long` +
      (overflow.promptTokens && overflow.limitTokens
        ? ` (${overflow.promptTokens} real tokens > ${overflow.limitTokens})`
        : '') +
      `; est. tokens ${estimatedBefore} → ${estimatedAfter} (forced trigger ${plan.targetTokens}, ` +
      `sized from ${plan.basis === 'provider_counts' ? 'the provider counts' : 'the estimate'}` +
      (resultCharsCut > 0 ? `, ${resultCharsCut} chars cut from the latest tool results` : '') +
      ')'
  );
  if (args.abortSignal.aborted) {
    throw new DOMException('run aborted during overflow recovery', 'AbortError');
  }
  if (estimatedAfter >= estimatedBefore) {
    throw new ContextOverflowError({ overflow, outcome: 'unfoldable', cause: args.cause });
  }
  return messages;
}
