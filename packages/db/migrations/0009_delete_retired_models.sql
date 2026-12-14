-- Models unavailable to every caller leave the catalog: the Codex CLI rejects
-- codex-latest and API-key calls to it 404, and claude-sonnet-4-5 is retired
-- (anthropic.com/news/model-deprecations). The seed file does not insert them,
-- so fresh installs and resets never have them; this removes the rows that
-- existing installs seeded. The other Codex models are refused only with
-- ChatGPT sign-in, so they stay for API-key users.
DELETE FROM public.models
WHERE id IN (
  'codex:codex-latest',
  'anthropic:claude-sonnet-4-5',
  'anthropic:claude-sonnet-4-5-20250929'
);
