CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL REFERENCES public.patient_profiles(user_id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_patient_idx ON public.push_subscriptions(patient_user_id);

CREATE TABLE IF NOT EXISTS public.push_reminder_deliveries (
  dose_event_id uuid NOT NULL REFERENCES public.dose_events(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.push_subscriptions(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (dose_event_id, subscription_id)
);

COMMENT ON TABLE public.push_subscriptions IS 'Patient-owned Web Push device endpoints; keys are private credentials.';
COMMENT ON TABLE public.push_reminder_deliveries IS 'Idempotency ledger preventing duplicate Web Push reminders per dose and device.';
