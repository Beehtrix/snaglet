import {
  ProviderRetryHandledError,
  classifyContextOverflow,
  isProviderRetryHandledError,
  isTransientProviderError,
} from '@server/services/ProviderChatService/errors';

describe('provider error classification', () => {
  test.each([
    new TypeError('terminated'),
    new Error('OpenAI 503 Service Unavailable'),
    new Error('Anthropic request failed [status=529]'),
    Object.assign(new Error('rate limited'), { status: 429 }),
    new Error('ECONNRESET'),
    new Error('socket hang up'),
  ])('recognizes transient provider failures', (error) => {
    expect(isTransientProviderError(error)).toBe(true);
  });

  test('walks undici cause chains for network codes', () => {
    const cause = Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' });
    expect(isTransientProviderError(new TypeError('fetch failed', { cause }))).toBe(true);
  });

  test('treats a failed DNS lookup as transient (dropped Wi-Fi reports ENOTFOUND)', () => {
    const cause = Object.assign(new Error('getaddrinfo ENOTFOUND api.anthropic.com'), {
      code: 'ENOTFOUND',
    });
    expect(isTransientProviderError(new TypeError('fetch failed', { cause }))).toBe(true);
    expect(
      isTransientProviderError(
        new Error('Anthropic request failed: ENOTFOUND: getaddrinfo ENOTFOUND api.anthropic.com')
      )
    ).toBe(true);
  });

  test.each([
    new Error('OpenAI request failed (401): invalid api key'),
    new Error('HTTP status 403 Forbidden'),
    new Error('request failed (400): invalid_request_error'),
    new Error('maximum context length exceeded'),
    Object.assign(new Error('request aborted'), { name: 'AbortError' }),
  ])('does not retry permanent or user-abort failures', (error) => {
    expect(isTransientProviderError(error)).toBe(false);
  });

  test('marks adapter-level retry errors so the turn does not retry them again', () => {
    const error = new ProviderRetryHandledError('request failed [status=503]');
    expect(isTransientProviderError(error)).toBe(true);
    expect(isProviderRetryHandledError(error)).toBe(true);
  });
});

describe('context overflow classification', () => {
  test('reads the counted prompt and the limit from an Anthropic rejection', () => {
    const error = new Error(
      'prompt is too long: 1000123 tokens > 1000000 maximum ' +
        '[status=400, type=invalid_request_error, model=claude-test]'
    );
    expect(classifyContextOverflow(error)).toEqual({
      promptTokens: 1_000_123,
      limitTokens: 1_000_000,
    });
  });

  test('reads prompt, requested output and limit when Anthropic sums input and max_tokens', () => {
    const error = new Error(
      'input length and `max_tokens` exceed context limit: 195000 + 8192 > 200000, decrease ' +
        'input length or `max_tokens` and try again [status=400, type=invalid_request_error]'
    );
    expect(classifyContextOverflow(error)).toEqual({
      promptTokens: 195_000,
      requestedOutputTokens: 8_192,
      limitTokens: 200_000,
    });
  });

  test('reads both numbers from an OpenAI-compatible chat completions rejection', () => {
    const error = new Error(
      "This model's maximum context length is 128000 tokens. However, your messages resulted " +
        'in 131072 tokens. Please reduce the length of the messages.'
    );
    expect(classifyContextOverflow(error)).toEqual({
      promptTokens: 131_072,
      limitTokens: 128_000,
    });
  });

  test('splits messages and completion when an OpenAI-compatible provider reports them', () => {
    const error = new Error(
      "This model's maximum context length is 8192 tokens. However, you requested 9000 tokens " +
        '(8000 in the messages, 1000 in the completion). Please reduce the length of the messages ' +
        'or completion.'
    );
    expect(classifyContextOverflow(error)).toEqual({
      promptTokens: 8_000,
      requestedOutputTokens: 1_000,
      limitTokens: 8_192,
    });
  });

  test('recognizes a Responses API rejection by its code, which states no numbers', () => {
    const error = new Error(
      'Codex request failed (400): Your input exceeds the context window of this model. ' +
        'Please adjust your input and try again. (context_length_exceeded)'
    );
    expect(classifyContextOverflow(error)).toEqual({});
  });

  test('recognizes the code on a structured error object', () => {
    const error = Object.assign(new Error('Bad Request'), { code: 'context_length_exceeded' });
    expect(classifyContextOverflow(error)).toEqual({});
  });

  test('reads both numbers from a Gemini rejection', () => {
    const error = new Error(
      'The input token count (1200000) exceeds the maximum number of tokens allowed (1048576).'
    );
    expect(classifyContextOverflow(error)).toEqual({
      promptTokens: 1_200_000,
      limitTokens: 1_048_576,
    });
  });

  test('reads both numbers from an xAI rejection', () => {
    const error = new Error(
      "This model's maximum prompt length is 131072 but the request contains 140000 tokens."
    );
    expect(classifyContextOverflow(error)).toEqual({
      promptTokens: 140_000,
      limitTokens: 131_072,
    });
  });

  test.each([
    'context window exceeded',
    'context overflow',
    'the request exceeds the available context size, try increasing it',
    'Trying to keep the first 5413 tokens when context the overflows. However, the model is ' +
      'loaded with context length of only 4096 tokens',
    'Prompt contains 40000 tokens, too large for model with 32768 maximum context length',
    'Input is too long for requested model.',
  ])('recognizes a generic overflow message: %s', (message) => {
    expect(classifyContextOverflow(new Error(message))).not.toBeNull();
  });

  test('walks the cause chain', () => {
    const cause = new Error('prompt is too long: 210000 tokens > 200000 maximum');
    expect(classifyContextOverflow(new Error('request failed', { cause }))).toEqual({
      promptTokens: 210_000,
      limitTokens: 200_000,
    });
  });

  test.each([
    new Error('OpenAI request failed (401): invalid api key'),
    new Error('Anthropic request failed [status=529] overloaded_error'),
    new Error('request failed (400): invalid_request_error'),
    new TypeError('fetch failed'),
    new Error('Model stream stalled: no output from openai for 5m'),
    // A per-minute token rate limit is not a context overflow: folding history does not lift it.
    Object.assign(
      new Error(
        'Request too large for gpt-test on tokens per min (TPM): Limit 30000, Requested 41000.'
      ),
      { status: 429 }
    ),
    new Error('Rate limit reached: too many tokens per minute'),
    // The model stopped at its output cap; the prompt fit.
    new Error('max_tokens: 200000 > 128000, which is the maximum allowed number of output tokens'),
    Object.assign(new Error('prompt is too long: 9 tokens > 8 maximum'), { name: 'AbortError' }),
    null,
    undefined,
  ])('leaves other failures alone', (error) => {
    expect(classifyContextOverflow(error)).toBeNull();
  });

  test('a context overflow stays non-transient, so the plain resend never fires for it', () => {
    const error = new Error('prompt is too long: 1000123 tokens > 1000000 maximum [status=400]');
    expect(isTransientProviderError(error)).toBe(false);
  });
});
