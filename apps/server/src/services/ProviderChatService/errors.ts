import { isRecord } from '@snaglet/shared/utils';

/**
 * Connection-level failure codes that occur *before any response byte* — the
 * socket is closed/reset or the connect/DNS times out. Always safe to re-send
 * because nothing has streamed yet. `.code` is the undici/Node error code
 * unwrapped from `fetch`'s generic `TypeError`. Shared by the turn-level
 * transient classifier below and provider adapters' own retry loops.
 */
export const TRANSIENT_NETWORK_CODES: ReadonlySet<string> = new Set([
  'UND_ERR_SOCKET', // "other side closed" — server dropped the connection
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'EAI_AGAIN', // transient DNS failure
  // DNS lookup failed outright. A dropped Wi-Fi or VPN reports this rather
  // than EAI_AGAIN on macOS; a typo'd host only costs the short retry window.
  'ENOTFOUND',
]);

const NON_TRANSIENT_MESSAGE_RE =
  /(?:authentication|unauthori[sz]ed|forbidden|invalid[_ ]request|bad request|context (?:length|window)|context overflow|maximum context|prompt (?:is )?too long|too many tokens)/i;
const TRANSIENT_MESSAGE_RE =
  /(?:\bterminated\b|\b(?:ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|EAI_AGAIN|ENOTFOUND|UND_ERR_(?:SOCKET|CONNECT_TIMEOUT|HEADERS_TIMEOUT|BODY_TIMEOUT))\b|fetch failed|socket (?:closed|hang up)|connection (?:closed|reset|refused)|network error|overloaded(?:_error)?|service unavailable|gateway timeout)/i;

/**
 * Provider adapters with their own pre-content retry loop use this base class
 * for the error that escapes after that loop is exhausted. The turn-level
 * recovery policy must not retry it again and multiply an adapter's attempts.
 */
export class ProviderRetryHandledError extends Error {
  readonly providerRetryHandled = true;
}

export function isProviderRetryHandledError(raw: unknown): boolean {
  return (
    raw instanceof ProviderRetryHandledError || (isRecord(raw) && raw.providerRetryHandled === true)
  );
}

/**
 * Classify provider failures that are safe to resend once at the turn layer.
 * Walks the `cause` chain because undici wraps socket codes under a generic
 * `TypeError: fetch failed` / `TypeError: terminated` error.
 */
export function isTransientProviderError(raw: unknown): boolean {
  const chain = collectErrorChain(raw);
  if (chain.some(isAbortError)) return false;

  const messages = chain.map(readMessage).filter((value) => value.length > 0);
  const combinedMessage = messages.join(' | ');
  const statuses = chain.flatMap(readStatuses);

  // An explicit non-429 4xx wins over generic network wording. Authentication,
  // invalid-request, and context-window failures cannot heal on retry.
  if (statuses.some((status) => status >= 400 && status < 500 && status !== 429)) return false;
  if (NON_TRANSIENT_MESSAGE_RE.test(combinedMessage)) return false;

  if (statuses.some((status) => status === 429 || (status >= 500 && status < 600))) return true;
  if (chain.some((value) => TRANSIENT_NETWORK_CODES.has(readCode(value)))) return true;
  return TRANSIENT_MESSAGE_RE.test(combinedMessage);
}

/**
 * What a provider said when it refused a request because the prompt does not fit the model's
 * context window. The numbers are present only when the provider's message states them; they are
 * the provider's own token counts, so they say how far over the request really was.
 */
export interface ContextOverflowInfo {
  /** Tokens the provider counted in the prompt. */
  promptTokens?: number;
  /** Output tokens the provider added to the prompt before comparing, when it says so. */
  requestedOutputTokens?: number;
  /** The limit the provider compared against. */
  limitTokens?: number;
}

/** Message shapes that state the counts, most specific first. Groups are named by meaning. */
const CONTEXT_OVERFLOW_COUNT_PATTERNS: readonly RegExp[] = [
  // Anthropic: "prompt is too long: 1000123 tokens > 1000000 maximum"
  new RegExp(
    String.raw`prompt is too long:\s*(?<prompt>\d[\d,_]*)\s*tokens?\s*>\s*(?<limit>\d[\d,_]*)`,
    'i'
  ),
  // Anthropic: "input length and \`max_tokens\` exceed context limit: 195000 + 8192 > 200000"
  new RegExp(
    String.raw`exceed context limit:\s*(?<prompt>\d[\d,_]*)\s*\+\s*(?<output>\d[\d,_]*)\s*>\s*(?<limit>\d[\d,_]*)`,
    'i'
  ),
  // OpenAI-compatible: "maximum context length is 8192 tokens. However, you requested 9000
  // tokens (8000 in the messages, 1000 in the completion)"
  new RegExp(
    String.raw`maximum context length is\s*(?<limit>\d[\d,_]*)\s*tokens[\s\S]{0,120}?\(\s*(?<prompt>\d[\d,_]*)\s*in the messages,\s*(?<output>\d[\d,_]*)\s*in the completion`,
    'i'
  ),
  // OpenAI-compatible: "maximum context length is 128000 tokens. However, your messages
  // resulted in 131072 tokens"
  new RegExp(
    String.raw`maximum context length is\s*(?<limit>\d[\d,_]*)\s*tokens[\s\S]{0,80}?resulted in\s*(?<prompt>\d[\d,_]*)\s*tokens`,
    'i'
  ),
  // Gemini: "The input token count (1200000) exceeds the maximum number of tokens allowed
  // (1048576)"
  new RegExp(
    String.raw`input token count\s*\(?\s*(?<prompt>\d[\d,_]*)\s*\)?\s*exceeds the maximum number of tokens allowed\s*\(?\s*(?<limit>\d[\d,_]*)`,
    'i'
  ),
  // xAI: "maximum prompt length is 131072 but the request contains 140000 tokens"
  new RegExp(
    String.raw`maximum prompt length is\s*(?<limit>\d[\d,_]*)[\s\S]{0,40}?request contains\s*(?<prompt>\d[\d,_]*)\s*tokens`,
    'i'
  ),
];

/** Wording that means "the prompt does not fit", for providers that state no usable counts. */
const CONTEXT_OVERFLOW_MESSAGE_RE = new RegExp(
  [
    String.raw`context[_ ]length[_ ]exceeded`,
    String.raw`context[_ ]window[_ ]exceeded`,
    String.raw`context (?:the )?overflows?`,
    String.raw`maximum context length`,
    String.raw`maximum prompt length`,
    String.raw`exceeds? (?:the )?(?:available |maximum |model'?s? )?context (?:length|window|limit|size)`,
    String.raw`exceeds? the context window`,
    String.raw`context (?:length|window|limit|size)[^.]{0,60}exceeded`,
    String.raw`(?:prompt|input) (?:is )?too long`,
    String.raw`input token count[^.]{0,40}exceeds`,
    String.raw`too many (?:input |prompt )?tokens`,
  ].join('|'),
  'i'
);

/** A per-minute token rate limit talks about tokens too, and no fold lifts it. */
const TOKEN_RATE_LIMIT_RE = /rate[_ -]?limit|per[_ -]min|\bTPM\b|quota/i;

function parseTokenCount(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value.replace(/[,_]/g, ''));
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

/**
 * Classify a provider failure as "the prompt does not fit the context window", or null for any
 * other failure. The one place that knows how each provider words it: callers branch on the
 * result and never match provider text themselves. Walks the `cause` chain like the transient
 * classifier. A user abort is never an overflow.
 */
export function classifyContextOverflow(raw: unknown): ContextOverflowInfo | null {
  const chain = collectErrorChain(raw);
  if (chain.length === 0 || chain.some(isAbortError)) return null;

  const combinedMessage = chain
    .map(readMessage)
    .filter((value) => value.length > 0)
    .join(' | ');
  const hasOverflowCode = chain.some((value) => {
    const code = readCode(value);
    return code === 'CONTEXT_LENGTH_EXCEEDED' || code === 'CONTEXT_WINDOW_EXCEEDED';
  });
  if (!hasOverflowCode && !CONTEXT_OVERFLOW_MESSAGE_RE.test(combinedMessage)) return null;
  if (
    chain.some((value) => readStatuses(value).includes(429)) ||
    TOKEN_RATE_LIMIT_RE.test(combinedMessage)
  ) {
    return null;
  }

  for (const pattern of CONTEXT_OVERFLOW_COUNT_PATTERNS) {
    const groups = pattern.exec(combinedMessage)?.groups;
    if (!groups) continue;
    const promptTokens = parseTokenCount(groups.prompt);
    const requestedOutputTokens = parseTokenCount(groups.output);
    const limitTokens = parseTokenCount(groups.limit);
    return {
      ...(promptTokens !== undefined ? { promptTokens } : {}),
      ...(requestedOutputTokens !== undefined ? { requestedOutputTokens } : {}),
      ...(limitTokens !== undefined ? { limitTokens } : {}),
    };
  }
  return {};
}

function collectErrorChain(raw: unknown): unknown[] {
  const chain: unknown[] = [];
  const seen = new Set<unknown>();
  let current: unknown = raw;
  while (current != null && !seen.has(current) && chain.length < 8) {
    chain.push(current);
    seen.add(current);
    current = isRecord(current) ? current.cause : undefined;
  }
  return chain;
}

function isAbortError(value: unknown): boolean {
  return isRecord(value) && value.name === 'AbortError';
}

function readMessage(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!isRecord(value)) return '';
  const name = typeof value.name === 'string' ? value.name : '';
  const message = typeof value.message === 'string' ? value.message : '';
  return `${name} ${message}`.trim();
}

function readCode(value: unknown): string {
  if (!isRecord(value)) return '';
  return typeof value.code === 'string' ? value.code.toUpperCase() : '';
}

function readStatuses(value: unknown): number[] {
  const statuses: number[] = [];
  if (isRecord(value)) {
    for (const key of ['status', 'statusCode'] as const) {
      const candidate = value[key];
      if (typeof candidate === 'number' && Number.isInteger(candidate)) statuses.push(candidate);
    }
  }

  const message = readMessage(value);
  const contextualStatusRe =
    /(?:\bhttp(?: status)?|\bstatus(?:code)?|request failed)\s*[=:(-]?\s*(\d{3})\b|\((\d{3})\)/gi;
  for (const match of message.matchAll(contextualStatusRe)) {
    const parsed = Number(match[1] ?? match[2]);
    if (Number.isInteger(parsed)) statuses.push(parsed);
  }
  // Common provider strings omit a status label (for example
  // "OpenAI 503 Service Unavailable"). Restrict the loose match to statuses
  // that could actually be transient so model ids and token counts are ignored.
  for (const match of message.matchAll(/\b(429|5\d{2})\b/g)) {
    statuses.push(Number(match[1]));
  }
  return statuses;
}
