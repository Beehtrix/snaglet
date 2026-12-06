jest.mock('@server/config/logger', () => ({ logger: { info: jest.fn() } }));
import { logger } from '@server/config/logger';

it('redacts encrypted reasoning even when full provider payload logging is enabled', () => {
  const old = process.env.LOG_PROVIDER_PAYLOADS;
  const full = process.env.LOG_PROVIDER_FULL_PAYLOADS;
  process.env.LOG_PROVIDER_PAYLOADS = 'true';
  process.env.LOG_PROVIDER_FULL_PAYLOADS = 'true';
  try {
    jest.isolateModules(() => {
      const { logProviderPayload } = jest.requireActual(
        '@server/services/ProviderChatService/shared'
      );
      logProviderPayload(
        'openai',
        { id: 'test-agent', modelId: 'test-model' },
        {
          input: [{ type: 'reasoning', encrypted_content: 'opaque-test-state' }],
        }
      );
    });
    const output = (logger.info as jest.Mock).mock.calls.map(([line]) => String(line)).join('\n');
    expect(output).not.toContain('opaque-test-state');
    expect(output).toContain('[REDACTED]');
  } finally {
    if (old === undefined) delete process.env.LOG_PROVIDER_PAYLOADS;
    else process.env.LOG_PROVIDER_PAYLOADS = old;
    if (full === undefined) delete process.env.LOG_PROVIDER_FULL_PAYLOADS;
    else process.env.LOG_PROVIDER_FULL_PAYLOADS = full;
  }
});
