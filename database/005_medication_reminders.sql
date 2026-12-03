CREATE TABLE IF NOT EXISTS public.medication_reminder_preferences (
  patient_user_id uuid PRIMARY KEY REFERENCES public.patient_profiles (user_id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  lead_minutes smallint NOT NULL DEFAULT 0 CHECK (lead_minutes IN (0, 5, 10, 15, 30)),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.medication_reminder_preferences IS 'Patient-owned browser reminder preferences for scheduled medication doses.';
