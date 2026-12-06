jest.mock('@server/services/ProviderCredentialService', () => ({
  providerCredentialService: { getSecret: jest.fn(async () => 'test-key') },
}));
import { discoverOpenAIModels } from '@server/services/ProviderModelDiscoveryService/normalizers/openai';
afterEach(() => jest.restoreAllMocks());
it('recognizes reasoning generations without a list of individual model names', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        data: ['gpt-6.2-astra', 'gpt-12-test', 'o9-test', 'gpt-4o'].map((id) => ({ id })),
      })
    )
  );
  const models = await discoverOpenAIModels();
  for (const model of models) expect(model.supportsReasoning).toBe(model.modelId !== 'gpt-4o');
  expect(models).toHaveLength(4);
});
