CREATE TABLE public.run_provider_replays (
    run_id text PRIMARY KEY REFERENCES public.runs(id) ON DELETE CASCADE,
    messages jsonb NOT NULL CHECK (jsonb_typeof(messages) = 'array')
);
