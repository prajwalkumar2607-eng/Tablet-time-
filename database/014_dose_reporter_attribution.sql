-- The shared account session identifies the account, but cannot know which
-- person used a shared phone. Record a self-reported label alongside it.
ALTER TABLE public.dose_events
  ADD COLUMN IF NOT EXISTS reported_by_label varchar(80);

COMMENT ON COLUMN public.dose_events.reported_by_label IS
  'Self-reported person label entered at confirmation time and not independently verified.';
